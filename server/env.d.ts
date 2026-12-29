interface Env {
  ASSETS: Fetcher
  DB: D1Database // players' notes, daily counts
  MAIN?: Fetcher // the main site, from the experimental one
  FEEDBACK_LIMIT: RateLimit
  EVENT_LIMIT: RateLimit
  ADMIN_LIMIT: RateLimit
  ADMIN_PASSCODE?: string // secret: opens /admin/stats
  TELEGRAM_BOT_TOKEN?: string // secrets: where notes and reports go
  TELEGRAM_CHAT_ID?: string
  Group: DurableObjectNamespace<import('./group').Group>
  Handoff: DurableObjectNamespace<import('./handoff').Handoff>
  Lobby: DurableObjectNamespace<import('./lobby').Lobby>
  StitchRoom: DurableObjectNamespace<import('./stitchfour/room').StitchRoom>
  LudoRoom: DurableObjectNamespace<import('./table/rooms').LudoRoom>
  ChessRoom: DurableObjectNamespace<import('./table/rooms').ChessRoom>
  ScribbleRoom: DurableObjectNamespace<import('./table/rooms').ScribbleRoom>
  CheckersRoom: DurableObjectNamespace<import('./table/rooms').CheckersRoom>
  SnakesRoom: DurableObjectNamespace<import('./table/rooms').SnakesRoom>
  TictactoeRoom: DurableObjectNamespace<import('./table/rooms').TictactoeRoom>
  DotsRoom: DurableObjectNamespace<import('./table/rooms').DotsRoom>
  AyoRoom: DurableObjectNamespace<import('./table/rooms').AyoRoom>
  KnowmeRoom: DurableObjectNamespace<import('./table/rooms').KnowmeRoom>
  MemoryRoom: DurableObjectNamespace<import('./table/rooms').MemoryRoom>
  JigsawRoom: DurableObjectNamespace<import('./table/rooms').JigsawRoom>
  ChalkRoom: DurableObjectNamespace<import('./table/rooms').ChalkRoom>
  NeedleRoom: DurableObjectNamespace<import('./table/rooms').NeedleRoom>
  FabricRoom: DurableObjectNamespace<import('./fabricman/room').FabricRoom>
  WhotRoom: DurableObjectNamespace<import('./whot/room').WhotRoom>
}
