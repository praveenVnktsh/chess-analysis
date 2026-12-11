// Real public chess.com game (archive entry + trimmed www callback payload) captured 2026-12-09.
const fixture = {
  "callback": {
    "game": {
      "id": 189190879706,
      "endTime": 1796865655,
      "moveList": "kA0Kbs5Qgv!TmC9zlt8!iqzsjsZRow3VfoT3vFQ0eg45nDKDwD1LCKYItBRKDK2MBJMFcV!?V979JR0QRZ6ZdZQKZL92gh5!oJ!8ae89LN9fef2MN8?2fg",
      "moveTimestamps": "1800,1800,1791,1797,1778,1793,1772,1784,1765,1774,1761,1763,1755,1761,1748,1751,1740,1749,1731,1742,1715,1738,1625,1696,1593,1560,1578,1497,1547,1408,1536,1396,1460,1346,1459,1243,1439,1242,1417,1191,1408,1185,1404,1184,1392,1168,1378,1152,1297,1060,1243,1019,1227,963,1226,899,1191,880,1181,859",
      "isRated": true,
      "isFinished": true,
      "colorOfWinner": "white",
      "gameEndReason": "resigned",
      "pgnHeaders": {
        "Event": "Live Chess",
        "Site": "Chess.com",
        "Date": "2026.12.10",
        "White": "Hikaru",
        "Black": "AaronBazanRomero",
        "Result": "1-0",
        "ECO": "A28",
        "WhiteElo": 3490,
        "BlackElo": 2900,
        "TimeControl": "180",
        "EndTime": "1:20:55 GMT+0000",
        "Termination": "Hikaru won by resignation",
        "SetUp": "1",
        "FEN": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
      }
    },
    "players": {
      "top": {
        "username": "AaronBazanRomero",
        "color": "black",
        "rating": 2900
      },
      "bottom": {
        "username": "Hikaru",
        "color": "white",
        "rating": 3490
      }
    }
  },
  "archiveGame": {
    "url": "https://www.chess.com/game/live/189190879706",
    "pgn": "[Event \"Live Chess\"]\n[Site \"Chess.com\"]\n[Date \"2026.12.10\"]\n[Round \"-\"]\n[White \"Hikaru\"]\n[Black \"AaronBazanRomero\"]\n[Result \"1-0\"]\n[CurrentPosition \"4Q3/pp4kn/8/2pBn1q1/2P4p/P1P5/7P/6RK b - - 4 30\"]\n[Timezone \"UTC\"]\n[ECO \"A28\"]\n[ECOUrl \"https://www.chess.com/openings/English-Opening-Four-Knights-Nimzowitsch-Variation-4...Bb4-5.d3\"]\n[UTCDate \"2026.12.10\"]\n[UTCTime \"01:18:09\"]\n[WhiteElo \"3490\"]\n[BlackElo \"2900\"]\n[TimeControl \"180\"]\n[Termination \"Hikaru won by resignation\"]\n[StartTime \"01:18:09\"]\n[EndDate \"2026.12.10\"]\n[EndTime \"01:20:55\"]\n[Link \"https://www.chess.com/game/live/8faacd66-f437-11f1-9337-ac181801000f\"]\n\n1. c4 {[%clk 0:03:00]} 1... e5 {[%clk 0:03:00]} 2. Nc3 {[%clk 0:02:59.1]} 2... Nc6 {[%clk 0:02:59.7]} 3. Nf3 {[%clk 0:02:57.8]} 3... Nf6 {[%clk 0:02:59.3]} 4. e4 {[%clk 0:02:57.2]} 4... Bb4 {[%clk 0:02:58.4]} 5. d3 {[%clk 0:02:56.5]} 5... O-O {[%clk 0:02:57.4]} 6. a3 {[%clk 0:02:56.1]} 6... Bxc3+ {[%clk 0:02:56.3]} 7. bxc3 {[%clk 0:02:55.5]} 7... d6 {[%clk 0:02:56.1]} 8. g3 {[%clk 0:02:54.8]} 8... h6 {[%clk 0:02:55.1]} 9. Bg2 {[%clk 0:02:54]} 9... Nh7 {[%clk 0:02:54.9]} 10. Nh4 {[%clk 0:02:53.1]} 10... Ne7 {[%clk 0:02:54.2]} 11. O-O {[%clk 0:02:51.5]} 11... Rb8 {[%clk 0:02:53.8]} 12. f4 {[%clk 0:02:42.5]} 12... exf4 {[%clk 0:02:49.6]} 13. gxf4 {[%clk 0:02:39.3]} 13... f5 {[%clk 0:02:36]} 14. e5 {[%clk 0:02:37.8]} 14... c5 {[%clk 0:02:29.7]} 15. d4 {[%clk 0:02:34.7]} 15... dxe5 {[%clk 0:02:20.8]} 16. fxe5 {[%clk 0:02:33.6]} 16... g5 {[%clk 0:02:19.6]} 17. d5 {[%clk 0:02:26]} 17... gxh4 {[%clk 0:02:14.6]} 18. Bxh6 {[%clk 0:02:25.9]} 18... Kh8 {[%clk 0:02:04.3]} 19. Bxf8 {[%clk 0:02:23.9]} 19... Qxf8 {[%clk 0:02:04.2]} 20. d6 {[%clk 0:02:21.7]} 20... Nc6 {[%clk 0:01:59.1]} 21. d7 {[%clk 0:02:20.8]} 21... Bxd7 {[%clk 0:01:58.5]} 22. Qxd7 {[%clk 0:02:20.4]} 22... Nxe5 {[%clk 0:01:58.4]} 23. Qxf5 {[%clk 0:02:19.2]} 23... Qg7 {[%clk 0:01:56.8]} 24. Kh1 {[%clk 0:02:17.8]} 24... Rg8 {[%clk 0:01:55.2]} 25. Bd5 {[%clk 0:02:09.7]} 25... Re8 {[%clk 0:01:46]} 26. Rae1 {[%clk 0:02:04.3]} 26... Rf8 {[%clk 0:01:41.9]} 27. Qh5 {[%clk 0:02:02.7]} 27... Rxf1+ {[%clk 0:01:36.3]} 28. Rxf1 {[%clk 0:02:02.6]} 28... Qg5 {[%clk 0:01:29.9]} 29. Qe8+ {[%clk 0:01:59.1]} 29... Kg7 {[%clk 0:01:28]} 30. Rg1 {[%clk 0:01:58.1]} 1-0\n",
    "time_control": "180",
    "time_class": "blitz",
    "end_time": 1796865655,
    "rated": true,
    "rules": "chess",
    "initial_setup": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    "white": {
      "username": "Hikaru",
      "rating": 3490,
      "result": "win"
    },
    "black": {
      "username": "AaronBazanRomero",
      "rating": 2900,
      "result": "resigned"
    }
  }
};
export default fixture;
