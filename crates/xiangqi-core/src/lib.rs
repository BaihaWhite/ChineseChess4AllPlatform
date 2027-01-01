//! `xiangqi-core`: Unified `u128` bitboard rules engine, notation, repetition referee,
//! and opening book shared by desktop/mobile apps, NNUE engine, and GPU SI training.

pub mod bitboard;
pub mod notation;
pub mod opening_book;
pub mod position;
pub mod rules;
pub mod zobrist;

pub use bitboard::{Bitboard, CoreMove, BOARD_COLS, BOARD_ROWS, NUM_SQUARES};
pub use notation::{move_to_chinese, move_to_dto, piece_char, pv_iccs_to_chinese};
pub use opening_book::{book_hash, OpeningBook};
pub use position::{FenError, Position, UndoInfo, INITIAL_FEN};
pub use rules::{GameSession, RepetitionVerdict};

#[cfg(test)]
mod tests {
    use super::*;
    use xiangqi_protocol::GameStatus;

    #[test]
    fn test_perft_initial_position() {
        let mut pos = Position::initial();
        assert_eq!(pos.perft(1), 44, "Xiangqi initial perft(1) must be 44");
        assert_eq!(pos.perft(2), 1_920, "Xiangqi initial perft(2) must be 1920");
        assert_eq!(pos.perft(3), 79_666, "Xiangqi initial perft(3) must be 79666");
    }

    #[test]
    fn test_fen_roundtrip_and_zobrist() {
        let mut pos = Position::initial();
        assert_eq!(pos.to_fen(), INITIAL_FEN);
        let h0 = pos.zobrist;

        // Cannon two to five: (7,7) -> (7,4), ICCS h2e2
        let mv = CoreMove::from_iccs("h2e2").unwrap();
        assert_eq!(move_to_chinese(&pos, mv), "炮二平五");
        let undo = pos.make_move(mv);
        assert_ne!(pos.zobrist, h0);

        let parsed = Position::from_fen(&pos.to_fen()).unwrap();
        assert_eq!(parsed.zobrist, pos.zobrist);

        pos.unmake_move(mv, undo);
        assert_eq!(pos.zobrist, h0);
        assert_eq!(pos.to_fen(), INITIAL_FEN);
    }

    #[test]
    fn test_opening_book_initial_hash_matches_asset() {
        let pos = Position::initial();
        assert_eq!(
            book_hash(&pos),
            0x2e6cf76453ad6708,
            "Book hash must match assets/opening_book.txt first entry"
        );
    }

    #[test]
    fn test_flying_king_rule() {
        // Two kings on file e with single red pawn between them; pawn cannot move sideways
        let mut pos = Position::from_fen("4k4/9/9/9/4P4/9/9/9/9/4K4 w - - 0 1").unwrap();
        let legal = pos.generate_legal_moves();
        // Pawn at (4,4) can advance to (3,4) but cannot slide left (4,3) or right (4,5)
        assert!(legal.contains(&CoreMove::from_coords(4, 4, 3, 4)));
        assert!(!legal.contains(&CoreMove::from_coords(4, 4, 4, 3)));
        assert!(!legal.contains(&CoreMove::from_coords(4, 4, 4, 5)));
    }

    #[test]
    fn test_perpetual_check_is_detected() {
        // Red King at (9,5) so Black King moving (0,3)<->(0,4) does not trigger flying-king.
        // Red Chariot perpetually checks on (1,3)<->(1,4).
        let mut session = GameSession::from_fen("3k5/3R5/9/9/9/9/9/9/9/5K3 b - - 0 1").unwrap();
        // Black king escapes check (0,3)->(0,4)
        session.play_move(CoreMove::from_coords(0, 3, 0, 4), None, None).unwrap();
        // Red checks (1,3)->(1,4)
        session.play_move(CoreMove::from_coords(1, 3, 1, 4), None, None).unwrap();
        // Black escapes (0,4)->(0,3)
        session.play_move(CoreMove::from_coords(0, 4, 0, 3), None, None).unwrap();
        // Red checks (1,4)->(1,3) [1st repeat]
        session.play_move(CoreMove::from_coords(1, 4, 1, 3), None, None).unwrap();
        // Black escapes (0,3)->(0,4)
        session.play_move(CoreMove::from_coords(0, 3, 0, 4), None, None).unwrap();
        // Red checks (1,3)->(1,4)
        session.play_move(CoreMove::from_coords(1, 3, 1, 4), None, None).unwrap();
        // Black escapes (0,4)->(0,3)
        session.play_move(CoreMove::from_coords(0, 4, 0, 3), None, None).unwrap();
        // Red checks (1,4)->(1,3) [3rd occurrence -> Red loses for perpetual check]
        session.play_move(CoreMove::from_coords(1, 4, 1, 3), None, None).unwrap();

        assert!(
            matches!(session.status, GameStatus::BlackWin { .. }),
            "Expected BlackWin on Red perpetual check, got {:?}",
            session.status
        );
    }
}
