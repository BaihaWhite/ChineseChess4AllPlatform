//! `xiangqi-net`: Cross-platform async LAN discovery + framed NDJSON TCP multiplayer engine.
//!
//! Architecture:
//! - **UDP Discovery** (port 19999 with `SO_REUSEADDR` / `SO_REUSEPORT` so even two windows on
//!   the same machine discover each other cleanly; falls back gracefully if broadcast is restricted).
//! - **Manual IP:Port Direct Connect** works even on Wi-Fi networks that block UDP broadcast.
//! - **Single Full-Duplex NDJSON TCP Stream** per match carrying `Invite` -> `InviteResponse` ->
//!   `Move` / `Undo` / `Draw` / `Resign` / `Rematch` / `Chat` / `Heartbeat` with zero sticky-packet bugs.

use rand::Rng;
use serde::{Deserialize, Serialize};
use socket2::{Domain, Protocol, Socket, Type};
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, UdpSocket as StdUdpSocket};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::tcp::OwnedWriteHalf;
use tokio::net::{TcpListener, TcpStream, UdpSocket};
use tokio::sync::{broadcast, Mutex};
use tokio::task::JoinHandle;
use xiangqi_protocol::{
    LanEvent, LanInvite, LanMatchInfo, LanPeer, LanStateSnapshot, Side, SidePreference,
    TimeControl,
};

pub const DEFAULT_DISCOVERY_PORT: u16 = 19999;
const PEER_TTL_MS: u64 = 9_000;
const BEACON_INTERVAL_MS: u64 = 1_800;

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn random_id(prefix: &str) -> String {
    let n: u64 = rand::thread_rng().gen();
    format!("{}_{:012x}", prefix, n & 0xffff_ffff_ffff)
}

/// Detect the primary non-loopback IPv4 LAN address via standard UDP route probing.
pub fn detect_local_ipv4() -> String {
    for target in ["192.168.1.1:80", "10.0.0.1:80", "8.8.8.8:80"] {
        if let Ok(sock) = StdUdpSocket::bind("0.0.0.0:0") {
            if sock.connect(target).is_ok() {
                if let Ok(local) = sock.local_addr() {
                    if let IpAddr::V4(v4) = local.ip() {
                        if !v4.is_loopback() {
                            return v4.to_string();
                        }
                    }
                }
            }
        }
    }
    "127.0.0.1".to_string()
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct DiscoveryBeacon {
    proto: u8,
    peer_id: String,
    name: String,
    tcp_port: u16,
    in_match: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "t", rename_all = "camelCase")]
enum WireMessage {
    Invite {
        invite_id: String,
        from_peer_id: String,
        from_name: String,
        from_port: u16,
        inviter_side: SidePreference,
        time_control: TimeControl,
    },
    InviteResponse {
        invite_id: String,
        accepted: bool,
        match_id: Option<String>,
        responder_name: String,
        assigned_inviter_side: Side,
        time_control: TimeControl,
        reason: Option<String>,
    },
    Move {
        from_row: u8,
        from_col: u8,
        to_row: u8,
        to_col: u8,
        ply: usize,
        remaining_ms: Option<u64>,
    },
    UndoRequest,
    UndoResponse {
        accepted: bool,
    },
    DrawOffer,
    DrawResponse {
        accepted: bool,
    },
    Resign,
    RematchRequest,
    RematchResponse {
        accepted: bool,
        /// The newly assigned side for the **requestor** (swapped colors by default).
        new_requestor_side: Option<Side>,
    },
    Chat {
        text: String,
        timestamp_ms: u64,
    },
    Ping,
    Pong,
    Leave,
}

async fn write_frame(writer: &mut OwnedWriteHalf, msg: &WireMessage) -> Result<(), String> {
    let mut line = serde_json::to_string(msg).map_err(|e| format!("serialize error: {}", e))?;
    line.push('\n');
    writer
        .write_all(line.as_bytes())
        .await
        .map_err(|e| format!("send error: {}", e))?;
    writer
        .flush()
        .await
        .map_err(|e| format!("flush error: {}", e))
}

struct PendingIncomingConn {
    invite: LanInvite,
    writer: Arc<Mutex<OwnedWriteHalf>>,
    reader: BufReader<tokio::net::tcp::OwnedReadHalf>,
    peer_ip: String,
}

struct ActiveConnection {
    info: LanMatchInfo,
    writer: Arc<Mutex<OwnedWriteHalf>>,
    reader_task: JoinHandle<()>,
}

struct InnerState {
    running: bool,
    peer_id: String,
    nickname: String,
    local_ip: String,
    tcp_port: u16,
    discovery_port: u16,
    peers: HashMap<String, LanPeer>,
    pending_incoming: Option<PendingIncomingConn>,
    pending_outgoing_to: Option<String>,
    pending_outgoing_task: Option<JoinHandle<()>>,
    active_conn: Option<ActiveConnection>,
    bg_tasks: Vec<JoinHandle<()>>,
}

/// Async LAN multiplayer manager safe to share across Tauri commands or standalone Tokio apps.
#[derive(Clone)]
pub struct LanManager {
    inner: Arc<Mutex<InnerState>>,
    events_tx: broadcast::Sender<LanEvent>,
}

impl Default for LanManager {
    fn default() -> Self {
        Self::new()
    }
}

impl LanManager {
    pub fn new() -> Self {
        let (events_tx, _) = broadcast::channel(128);
        Self {
            inner: Arc::new(Mutex::new(InnerState {
                running: false,
                peer_id: random_id("peer"),
                nickname: "棋友".to_string(),
                local_ip: detect_local_ipv4(),
                tcp_port: 0,
                discovery_port: DEFAULT_DISCOVERY_PORT,
                peers: HashMap::new(),
                pending_incoming: None,
                pending_outgoing_to: None,
                pending_outgoing_task: None,
                active_conn: None,
                bg_tasks: Vec::new(),
            })),
            events_tx,
        }
    }

    pub fn subscribe(&self) -> broadcast::Receiver<LanEvent> {
        self.events_tx.subscribe()
    }

    pub async fn start(&self, nickname: String) -> Result<LanStateSnapshot, String> {
        self.start_with_ports(nickname, 0, DEFAULT_DISCOVERY_PORT)
            .await
    }

    /// Start LAN listener + UDP discovery with explicit ports (pass `0` for ephemeral TCP port,
    /// pass `0` for `discovery_port` to disable UDP discovery during isolated unit tests).
    pub async fn start_with_ports(
        &self,
        nickname: String,
        tcp_bind_port: u16,
        discovery_port: u16,
    ) -> Result<LanStateSnapshot, String> {
        let clean_name = nickname.trim().to_string();
        if clean_name.is_empty() {
            return Err("昵称不能为空".into());
        }

        // If already running, just update nickname and refresh broadcast
        {
            let mut st = self.inner.lock().await;
            if st.running {
                st.nickname = clean_name;
                return Ok(self.build_snapshot(&st));
            }
        }

        let listener = TcpListener::bind(("0.0.0.0", tcp_bind_port))
            .await
            .map_err(|e| format!("无法监听 TCP 端口: {}", e))?;
        let actual_tcp_port = listener
            .local_addr()
            .map_err(|e| format!("读取本地端口失败: {}", e))?
            .port();
        let local_ip = detect_local_ipv4();

        let mut bg_tasks = Vec::new();

        // 1. TCP Accept loop
        let inner_accept = Arc::clone(&self.inner);
        let tx_accept = self.events_tx.clone();
        bg_tasks.push(tokio::spawn(async move {
            loop {
                let Ok((stream, addr)) = listener.accept().await else {
                    break;
                };
                let _ = stream.set_nodelay(true);
                let inner_c = Arc::clone(&inner_accept);
                let tx_c = tx_accept.clone();
                tokio::spawn(async move {
                    handle_incoming_tcp(inner_c, tx_c, stream, addr).await;
                });
            }
        }));

        // 2. UDP Discovery broadcast + receive + stale-peer pruning
        if discovery_port > 0 {
            if let Ok(udp) = create_shared_udp_socket(discovery_port) {
                let udp = Arc::new(udp);

                // Receiver task
                let udp_rx = Arc::clone(&udp);
                let inner_rx = Arc::clone(&self.inner);
                let tx_rx = self.events_tx.clone();
                bg_tasks.push(tokio::spawn(async move {
                    let mut buf = [0u8; 1024];
                    loop {
                        let Ok((len, from_addr)) = udp_rx.recv_from(&mut buf).await else {
                            break;
                        };
                        let Ok(beacon) = serde_json::from_slice::<DiscoveryBeacon>(&buf[..len]) else {
                            continue;
                        };
                        if beacon.proto != 2 {
                            continue;
                        }
                        let mut st = inner_rx.lock().await;
                        if beacon.peer_id == st.peer_id {
                            continue;
                        }
                        let peer = LanPeer {
                            peer_id: beacon.peer_id.clone(),
                            name: beacon.name,
                            ip: from_addr.ip().to_string(),
                            tcp_port: beacon.tcp_port,
                            last_seen_ms: now_ms(),
                            in_match: beacon.in_match,
                        };
                        st.peers.insert(beacon.peer_id, peer);
                        let peers = sorted_peers(&st.peers);
                        drop(st);
                        let _ = tx_rx.send(LanEvent::PeersUpdated { peers });
                    }
                }));

                // Periodic broadcaster + pruner task
                let udp_tx = Arc::clone(&udp);
                let inner_tx = Arc::clone(&self.inner);
                let tx_prune = self.events_tx.clone();
                bg_tasks.push(tokio::spawn(async move {
                    let mut interval =
                        tokio::time::interval(Duration::from_millis(BEACON_INTERVAL_MS));
                    loop {
                        interval.tick().await;
                        let (beacon, pruned_peers) = {
                            let mut st = inner_tx.lock().await;
                            if !st.running {
                                break;
                            }
                            let cutoff = now_ms().saturating_sub(PEER_TTL_MS);
                            let before = st.peers.len();
                            st.peers.retain(|_, p| p.last_seen_ms >= cutoff);
                            let pruned = if st.peers.len() != before {
                                Some(sorted_peers(&st.peers))
                            } else {
                                None
                            };
                            let b = DiscoveryBeacon {
                                proto: 2,
                                peer_id: st.peer_id.clone(),
                                name: st.nickname.clone(),
                                tcp_port: st.tcp_port,
                                in_match: st.active_conn.is_some(),
                            };
                            (b, pruned)
                        };
                        if let Some(peers) = pruned_peers {
                            let _ = tx_prune.send(LanEvent::PeersUpdated { peers });
                        }
                        send_beacon(&udp_tx, discovery_port, &beacon).await;
                    }
                }));
            }
        }

        let mut st = self.inner.lock().await;
        st.running = true;
        st.nickname = clean_name;
        st.local_ip = local_ip;
        st.tcp_port = actual_tcp_port;
        st.discovery_port = discovery_port;
        st.peers.clear();
        st.bg_tasks = bg_tasks;

        Ok(self.build_snapshot(&st))
    }

    pub async fn stop(&self) {
        self.leave_match().await;
        let mut st = self.inner.lock().await;
        st.running = false;
        st.peers.clear();
        st.pending_incoming = None;
        st.pending_outgoing_to = None;
        if let Some(h) = st.pending_outgoing_task.take() {
            h.abort();
        }
        for h in st.bg_tasks.drain(..) {
            h.abort();
        }
    }

    pub async fn state(&self) -> LanStateSnapshot {
        let st = self.inner.lock().await;
        self.build_snapshot(&st)
    }

    pub async fn broadcast_now(&self) -> Result<(), String> {
        let (running, discovery_port, beacon) = {
            let st = self.inner.lock().await;
            (
                st.running,
                st.discovery_port,
                DiscoveryBeacon {
                    proto: 2,
                    peer_id: st.peer_id.clone(),
                    name: st.nickname.clone(),
                    tcp_port: st.tcp_port,
                    in_match: st.active_conn.is_some(),
                },
            )
        };
        if !running || discovery_port == 0 {
            return Ok(());
        }
        if let Ok(sock) = UdpSocket::bind("0.0.0.0:0").await {
            let _ = sock.set_broadcast(true);
            send_beacon(&sock, discovery_port, &beacon).await;
        }
        Ok(())
    }

    /// Connect to a target peer (either discovered in LAN or manually entered IP:Port) and send an invite.
    pub async fn send_invite(
        &self,
        ip: String,
        port: u16,
        inviter_side: SidePreference,
        time_control: TimeControl,
    ) -> Result<(), String> {
        let (peer_id, nickname, my_port) = {
            let st = self.inner.lock().await;
            if !st.running {
                return Err("请先开启局域网大厅".into());
            }
            if st.active_conn.is_some() {
                return Err("你当前已在对局中".into());
            }
            if st.pending_outgoing_to.is_some() {
                return Err("已有等待对方回复的邀请，请先取消".into());
            }
            (st.peer_id.clone(), st.nickname.clone(), st.tcp_port)
        };

        let target_addr = format!("{}:{}", ip.trim(), port);
        let stream = tokio::time::timeout(
            Duration::from_secs(4),
            TcpStream::connect(&target_addr),
        )
        .await
        .map_err(|_| format!("连接 {} 超时，请检查 IP 和防火墙", target_addr))?
        .map_err(|e| format!("无法连接到 {}: {}", target_addr, e))?;
        let _ = stream.set_nodelay(true);

        let (read_half, mut write_half) = stream.into_split();
        let invite_id = random_id("inv");

        let invite_msg = WireMessage::Invite {
            invite_id: invite_id.clone(),
            from_peer_id: peer_id,
            from_name: nickname,
            from_port: my_port,
            inviter_side,
            time_control,
        };
        write_frame(&mut write_half, &invite_msg).await?;

        let writer = Arc::new(Mutex::new(write_half));
        let mut reader = BufReader::new(read_half);

        let inner_c = Arc::clone(&self.inner);
        let tx_c = self.events_tx.clone();
        let target_ip = ip.trim().to_string();

        let wait_task = tokio::spawn(async move {
            let mut line = String::new();
            let read_res = tokio::time::timeout(
                Duration::from_secs(45),
                reader.read_line(&mut line),
            )
            .await;

            match read_res {
                Ok(Ok(n)) if n > 0 => {
                    if let Ok(WireMessage::InviteResponse {
                        accepted,
                        match_id,
                        responder_name,
                        assigned_inviter_side,
                        time_control,
                        reason,
                        ..
                    }) = serde_json::from_str::<WireMessage>(line.trim())
                    {
                        let mut st = inner_c.lock().await;
                        st.pending_outgoing_to = None;
                        st.pending_outgoing_task = None;

                        if accepted {
                            let info = LanMatchInfo {
                                match_id: match_id.unwrap_or_else(|| random_id("match")),
                                opponent_name: responder_name.clone(),
                                opponent_ip: target_ip,
                                my_side: assigned_inviter_side,
                                time_control,
                            };
                            let reader_task = spawn_match_reader(
                                Arc::clone(&inner_c),
                                tx_c.clone(),
                                reader,
                                Arc::clone(&writer),
                                responder_name,
                            );
                            st.active_conn = Some(ActiveConnection {
                                info: info.clone(),
                                writer,
                                reader_task,
                            });
                            drop(st);
                            let _ = tx_c.send(LanEvent::MatchStarted { match_info: info });
                        } else {
                            drop(st);
                            let _ = tx_c.send(LanEvent::InviteRejected {
                                by_name: responder_name,
                                reason: reason.unwrap_or_else(|| "对方拒绝了邀请".into()),
                            });
                        }
                        return;
                    }
                }
                _ => {}
            }

            let mut st = inner_c.lock().await;
            st.pending_outgoing_to = None;
            st.pending_outgoing_task = None;
            drop(st);
            let _ = tx_c.send(LanEvent::InviteRejected {
                by_name: target_addr,
                reason: "邀请超时或对方已断开".into(),
            });
        });

        let mut st = self.inner.lock().await;
        st.pending_outgoing_to = Some(format!("{}:{}", ip.trim(), port));
        st.pending_outgoing_task = Some(wait_task);
        Ok(())
    }

    pub async fn cancel_outgoing_invite(&self) {
        let mut st = self.inner.lock().await;
        st.pending_outgoing_to = None;
        if let Some(h) = st.pending_outgoing_task.take() {
            h.abort();
        }
    }

    /// Accept or reject the currently pending incoming invite.
    pub async fn respond_invite(&self, accept: bool) -> Result<Option<LanMatchInfo>, String> {
        let (pending, my_name) = {
            let mut st = self.inner.lock().await;
            let p = st
                .pending_incoming
                .take()
                .ok_or_else(|| "当前没有待处理的邀请".to_string())?;
            (p, st.nickname.clone())
        };

        let assigned_inviter_side = match pending.invite.inviter_side {
            SidePreference::Red => Side::Red,
            SidePreference::Black => Side::Black,
            SidePreference::Random => {
                if rand::thread_rng().gen_bool(0.5) {
                    Side::Red
                } else {
                    Side::Black
                }
            }
        };

        if !accept {
            let mut w = pending.writer.lock().await;
            let _ = write_frame(
                &mut w,
                &WireMessage::InviteResponse {
                    invite_id: pending.invite.invite_id,
                    accepted: false,
                    match_id: None,
                    responder_name: my_name,
                    assigned_inviter_side,
                    time_control: pending.invite.time_control,
                    reason: Some("对方拒绝了邀请".into()),
                },
            )
            .await;
            return Ok(None);
        }

        let match_id = random_id("match");
        {
            let mut w = pending.writer.lock().await;
            write_frame(
                &mut w,
                &WireMessage::InviteResponse {
                    invite_id: pending.invite.invite_id,
                    accepted: true,
                    match_id: Some(match_id.clone()),
                    responder_name: my_name,
                    assigned_inviter_side,
                    time_control: pending.invite.time_control,
                    reason: None,
                },
            )
            .await?;
        }

        let my_side = assigned_inviter_side.opponent();
        let info = LanMatchInfo {
            match_id,
            opponent_name: pending.invite.from_name.clone(),
            opponent_ip: pending.peer_ip,
            my_side,
            time_control: pending.invite.time_control,
        };

        let reader_task = spawn_match_reader(
            Arc::clone(&self.inner),
            self.events_tx.clone(),
            pending.reader,
            Arc::clone(&pending.writer),
            pending.invite.from_name,
        );

        {
            let mut st = self.inner.lock().await;
            st.active_conn = Some(ActiveConnection {
                info: info.clone(),
                writer: pending.writer,
                reader_task,
            });
        }

        let _ = self.events_tx.send(LanEvent::MatchStarted {
            match_info: info.clone(),
        });
        Ok(Some(info))
    }

    async fn send_active(&self, msg: WireMessage) -> Result<(), String> {
        let writer = {
            let st = self.inner.lock().await;
            st.active_conn
                .as_ref()
                .map(|c| Arc::clone(&c.writer))
                .ok_or_else(|| "当前没有进行中的联机对局".to_string())?
        };
        let mut w = writer.lock().await;
        write_frame(&mut w, &msg).await
    }

    pub async fn send_move(
        &self,
        from_row: u8,
        from_col: u8,
        to_row: u8,
        to_col: u8,
        ply: usize,
        remaining_ms: Option<u64>,
    ) -> Result<(), String> {
        self.send_active(WireMessage::Move {
            from_row,
            from_col,
            to_row,
            to_col,
            ply,
            remaining_ms,
        })
        .await
    }

    pub async fn request_undo(&self) -> Result<(), String> {
        self.send_active(WireMessage::UndoRequest).await
    }

    pub async fn respond_undo(&self, accepted: bool) -> Result<(), String> {
        self.send_active(WireMessage::UndoResponse { accepted })
            .await
    }

    pub async fn offer_draw(&self) -> Result<(), String> {
        self.send_active(WireMessage::DrawOffer).await
    }

    pub async fn respond_draw(&self, accepted: bool) -> Result<(), String> {
        self.send_active(WireMessage::DrawResponse { accepted })
            .await
    }

    pub async fn resign(&self) -> Result<(), String> {
        self.send_active(WireMessage::Resign).await
    }

    pub async fn request_rematch(&self) -> Result<(), String> {
        self.send_active(WireMessage::RematchRequest).await
    }

    pub async fn respond_rematch(&self, accepted: bool) -> Result<Option<Side>, String> {
        let (new_my_side, new_requestor_side) = {
            let mut st = self.inner.lock().await;
            if let Some(ref mut conn) = st.active_conn {
                if accepted {
                    let swapped = conn.info.my_side.opponent();
                    conn.info.my_side = swapped;
                    (Some(swapped), Some(swapped.opponent()))
                } else {
                    (None, None)
                }
            } else {
                return Err("当前没有联机对局".into());
            }
        };

        self.send_active(WireMessage::RematchResponse {
            accepted,
            new_requestor_side,
        })
        .await?;
        Ok(new_my_side)
    }

    pub async fn send_chat(&self, text: String) -> Result<(), String> {
        let clean = text.trim().to_string();
        if clean.is_empty() {
            return Ok(());
        }
        self.send_active(WireMessage::Chat {
            text: clean,
            timestamp_ms: now_ms(),
        })
        .await
    }

    pub async fn leave_match(&self) {
        let active = {
            let mut st = self.inner.lock().await;
            st.active_conn.take()
        };
        if let Some(conn) = active {
            {
                let mut w = conn.writer.lock().await;
                let _ = write_frame(&mut w, &WireMessage::Leave).await;
            }
            conn.reader_task.abort();
        }
    }

    fn build_snapshot(&self, st: &InnerState) -> LanStateSnapshot {
        LanStateSnapshot {
            running: st.running,
            peer_id: st.peer_id.clone(),
            nickname: st.nickname.clone(),
            local_ip: st.local_ip.clone(),
            tcp_port: st.tcp_port,
            peers: sorted_peers(&st.peers),
            active_match: st.active_conn.as_ref().map(|c| c.info.clone()),
            pending_outgoing_to: st.pending_outgoing_to.clone(),
            pending_incoming: st.pending_incoming.as_ref().map(|p| p.invite.clone()),
        }
    }
}

fn sorted_peers(map: &HashMap<String, LanPeer>) -> Vec<LanPeer> {
    let mut list: Vec<LanPeer> = map.values().cloned().collect();
    list.sort_by(|a, b| a.name.cmp(&b.name).then(a.ip.cmp(&b.ip)));
    list
}

fn create_shared_udp_socket(port: u16) -> std::io::Result<UdpSocket> {
    let sock = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP))?;
    sock.set_reuse_address(true)?;
    #[cfg(unix)]
    let _ = sock.set_reuse_port(true);
    sock.set_broadcast(true)?;
    sock.set_nonblocking(true)?;
    let addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::UNSPECIFIED), port);
    sock.bind(&addr.into())?;
    let std_sock: StdUdpSocket = sock.into();
    UdpSocket::from_std(std_sock)
}

async fn send_beacon(sock: &UdpSocket, port: u16, beacon: &DiscoveryBeacon) {
    let Ok(payload) = serde_json::to_vec(beacon) else {
        return;
    };
    let _ = sock
        .send_to(&payload, SocketAddr::new(IpAddr::V4(Ipv4Addr::BROADCAST), port))
        .await;
}

async fn handle_incoming_tcp(
    inner: Arc<Mutex<InnerState>>,
    tx: broadcast::Sender<LanEvent>,
    stream: TcpStream,
    addr: SocketAddr,
) {
    let (read_half, mut write_half) = stream.into_split();
    let mut reader = BufReader::new(read_half);
    let mut line = String::new();

    let Ok(Ok(n)) = tokio::time::timeout(Duration::from_secs(5), reader.read_line(&mut line)).await
    else {
        return;
    };
    if n == 0 {
        return;
    }

    let Ok(WireMessage::Invite {
        invite_id,
        from_peer_id,
        from_name,
        from_port,
        inviter_side,
        time_control,
    }) = serde_json::from_str::<WireMessage>(line.trim())
    else {
        return;
    };

    let mut st = inner.lock().await;
    if st.active_conn.is_some() || st.pending_incoming.is_some() {
        let my_name = st.nickname.clone();
        drop(st);
        let _ = write_frame(
            &mut write_half,
            &WireMessage::InviteResponse {
                invite_id,
                accepted: false,
                match_id: None,
                responder_name: my_name,
                assigned_inviter_side: Side::Red,
                time_control,
                reason: Some("对方正在对局或处理其他邀请".into()),
            },
        )
        .await;
        return;
    }

    let peer_ip = addr.ip().to_string();
    let invite = LanInvite {
        invite_id,
        from_peer_id,
        from_name,
        from_ip: peer_ip.clone(),
        from_port,
        inviter_side,
        time_control,
    };
    st.pending_incoming = Some(PendingIncomingConn {
        invite: invite.clone(),
        writer: Arc::new(Mutex::new(write_half)),
        reader,
        peer_ip,
    });
    drop(st);
    let _ = tx.send(LanEvent::InviteReceived { invite });
}

fn spawn_match_reader(
    inner: Arc<Mutex<InnerState>>,
    tx: broadcast::Sender<LanEvent>,
    mut reader: BufReader<tokio::net::tcp::OwnedReadHalf>,
    writer: Arc<Mutex<OwnedWriteHalf>>,
    opponent_name: String,
) -> JoinHandle<()> {
    tokio::spawn(async move {
        let mut line = String::new();
        loop {
            line.clear();
            let read_res = tokio::time::timeout(Duration::from_secs(20), reader.read_line(&mut line)).await;
            match read_res {
                Ok(Ok(0)) => {
                    let mut st = inner.lock().await;
                    st.active_conn = None;
                    drop(st);
                    let _ = tx.send(LanEvent::PeerDisconnected {
                        reason: format!("{} 已断开连接", opponent_name),
                    });
                    break;
                }
                Ok(Ok(_)) => {
                    let Ok(msg) = serde_json::from_str::<WireMessage>(line.trim()) else {
                        continue;
                    };
                    match msg {
                        WireMessage::Move {
                            from_row,
                            from_col,
                            to_row,
                            to_col,
                            ply,
                            remaining_ms,
                        } => {
                            let _ = tx.send(LanEvent::OpponentMove {
                                from_row,
                                from_col,
                                to_row,
                                to_col,
                                ply,
                                remaining_ms,
                            });
                        }
                        WireMessage::UndoRequest => {
                            let _ = tx.send(LanEvent::UndoRequested {
                                by_name: opponent_name.clone(),
                            });
                        }
                        WireMessage::UndoResponse { accepted } => {
                            let _ = tx.send(LanEvent::UndoResolved { accepted });
                        }
                        WireMessage::DrawOffer => {
                            let _ = tx.send(LanEvent::DrawOffered {
                                by_name: opponent_name.clone(),
                            });
                        }
                        WireMessage::DrawResponse { accepted } => {
                            let _ = tx.send(LanEvent::DrawResolved { accepted });
                        }
                        WireMessage::Resign => {
                            let _ = tx.send(LanEvent::OpponentResigned {
                                by_name: opponent_name.clone(),
                            });
                        }
                        WireMessage::RematchRequest => {
                            let _ = tx.send(LanEvent::RematchRequested {
                                by_name: opponent_name.clone(),
                            });
                        }
                        WireMessage::RematchResponse {
                            accepted,
                            new_requestor_side,
                        } => {
                            if accepted {
                                if let Some(side) = new_requestor_side {
                                    let mut st = inner.lock().await;
                                    if let Some(ref mut c) = st.active_conn {
                                        c.info.my_side = side;
                                    }
                                }
                            }
                            let _ = tx.send(LanEvent::RematchResolved {
                                accepted,
                                new_my_side: new_requestor_side,
                            });
                        }
                        WireMessage::Chat { text, timestamp_ms } => {
                            let _ = tx.send(LanEvent::ChatReceived {
                                from_name: opponent_name.clone(),
                                text,
                                timestamp_ms,
                            });
                        }
                        WireMessage::Ping => {
                            let mut w = writer.lock().await;
                            let _ = write_frame(&mut w, &WireMessage::Pong).await;
                        }
                        WireMessage::Pong => {}
                        WireMessage::Leave => {
                            let mut st = inner.lock().await;
                            st.active_conn = None;
                            drop(st);
                            let _ = tx.send(LanEvent::PeerDisconnected {
                                reason: format!("{} 离开了房间", opponent_name),
                            });
                            break;
                        }
                        _ => {}
                    }
                }
                Ok(Err(_)) => {
                    let mut st = inner.lock().await;
                    st.active_conn = None;
                    drop(st);
                    let _ = tx.send(LanEvent::PeerDisconnected {
                        reason: format!("与 {} 的连接中断", opponent_name),
                    });
                    break;
                }
                Err(_) => {
                    // Idle timeout -> send heartbeat Ping to check liveness
                    let mut w = writer.lock().await;
                    if write_frame(&mut w, &WireMessage::Ping).await.is_err() {
                        drop(w);
                        let mut st = inner.lock().await;
                        st.active_conn = None;
                        drop(st);
                        let _ = tx.send(LanEvent::PeerDisconnected {
                            reason: format!("与 {} 连接超时", opponent_name),
                        });
                        break;
                    }
                }
            }
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_end_to_end_lan_invite_move_undo_draw_chat_disconnect() {
        let host = LanManager::new();
        let guest = LanManager::new();

        let mut host_rx = host.subscribe();
        let mut guest_rx = guest.subscribe();

        // Start two real TCP nodes on ephemeral ports (disable UDP broadcast for clean sandbox test)
        let host_state = host
            .start_with_ports("红方棋手".into(), 0, 0)
            .await
            .unwrap();
        let guest_state = guest
            .start_with_ports("黑方棋手".into(), 0, 0)
            .await
            .unwrap();

        assert!(host_state.running && host_state.tcp_port > 0);
        assert!(guest_state.running && guest_state.tcp_port > 0);

        // 1. Host invites Guest (Host requests Red, 10+5 clock)
        let tc = TimeControl {
            initial_secs: 600,
            increment_secs: 5,
        };
        host.send_invite("127.0.0.1".into(), guest_state.tcp_port, SidePreference::Red, tc)
            .await
            .unwrap();

        // 2. Guest receives InviteReceived event
        let ev_invite = tokio::time::timeout(Duration::from_secs(2), guest_rx.recv())
            .await
            .unwrap()
            .unwrap();
        match ev_invite {
            LanEvent::InviteReceived { invite } => {
                assert_eq!(invite.from_name, "红方棋手");
                assert_eq!(invite.time_control, tc);
            }
            other => panic!("Expected InviteReceived, got {:?}", other),
        }

        // 3. Guest accepts invite -> both sides emit MatchStarted with complementary sides
        let guest_match = guest.respond_invite(true).await.unwrap().unwrap();
        assert_eq!(guest_match.my_side, Side::Black);

        let ev_host_start = tokio::time::timeout(Duration::from_secs(2), host_rx.recv())
            .await
            .unwrap()
            .unwrap();
        match ev_host_start {
            LanEvent::MatchStarted { match_info } => {
                assert_eq!(match_info.my_side, Side::Red);
                assert_eq!(match_info.opponent_name, "黑方棋手");
            }
            other => panic!("Expected MatchStarted on host, got {:?}", other),
        }
        // Drain MatchStarted on guest
        let _ = guest_rx.recv().await.unwrap();

        // 4. Host plays 炮二平五 (7,7 -> 7,4) -> Guest receives OpponentMove immediately
        host.send_move(7, 7, 7, 4, 1, Some(598_000)).await.unwrap();
        let ev_move = tokio::time::timeout(Duration::from_secs(2), guest_rx.recv())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(
            ev_move,
            LanEvent::OpponentMove {
                from_row: 7,
                from_col: 7,
                to_row: 7,
                to_col: 4,
                ply: 1,
                remaining_ms: Some(598_000),
            }
        );

        // 5. Guest requests undo -> Host accepts -> Guest gets UndoResolved(true)
        guest.request_undo().await.unwrap();
        let ev_undo_req = tokio::time::timeout(Duration::from_secs(2), host_rx.recv())
            .await
            .unwrap()
            .unwrap();
        assert!(matches!(ev_undo_req, LanEvent::UndoRequested { .. }));

        host.respond_undo(true).await.unwrap();
        let ev_undo_res = tokio::time::timeout(Duration::from_secs(2), guest_rx.recv())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(ev_undo_res, LanEvent::UndoResolved { accepted: true });

        // 6. Quick chat message
        host.send_chat("请指教！".into()).await.unwrap();
        let ev_chat = tokio::time::timeout(Duration::from_secs(2), guest_rx.recv())
            .await
            .unwrap()
            .unwrap();
        match ev_chat {
            LanEvent::ChatReceived { from_name, text, .. } => {
                assert_eq!(from_name, "红方棋手");
                assert_eq!(text, "请指教！");
            }
            other => panic!("Expected ChatReceived, got {:?}", other),
        }

        // 7. Host offers draw -> Guest accepts
        host.offer_draw().await.unwrap();
        let _ = guest_rx.recv().await.unwrap();
        guest.respond_draw(true).await.unwrap();
        let ev_draw = tokio::time::timeout(Duration::from_secs(2), host_rx.recv())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(ev_draw, LanEvent::DrawResolved { accepted: true });

        // 8. Guest leaves match -> Host gets PeerDisconnected
        guest.leave_match().await;
        let ev_disc = tokio::time::timeout(Duration::from_secs(2), host_rx.recv())
            .await
            .unwrap()
            .unwrap();
        assert!(matches!(ev_disc, LanEvent::PeerDisconnected { .. }));

        host.stop().await;
        guest.stop().await;
    }
}
