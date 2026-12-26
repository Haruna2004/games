interface Env {
  ASSETS: Fetcher
  EVENTS?: AnalyticsEngineDataset // optional: see .env.example
  DB: D1Database // players' notes
  FEEDBACK_LIMIT: RateLimit
  TELEGRAM_BOT_TOKEN?: string // secrets: where new notes are announced
  TELEGRAM_CHAT_ID?: string
  Group: DurableObjectNamespace<import('./group').Group>
  Lobby: DurableObjectNamespace<import('./lobby').Lobby>
  StitchRoom: DurableObjectNamespace<import('./stitchfour/room').StitchRoom>
  LudoRoom: DurableObjectNamespace<import('./table/rooms').LudoRoom>
  ChessRoom: DurableObjectNamespace<import('./table/rooms').ChessRoom>
  PatchwordsRoom: DurableObjectNamespace<import('./table/rooms').PatchwordsRoom>
  CheckersRoom: DurableObjectNamespace<import('./table/rooms').CheckersRoom>
  SnakesRoom: DurableObjectNamespace<import('./table/rooms').SnakesRoom>
  TictactoeRoom: DurableObjectNamespace<import('./table/rooms').TictactoeRoom>
  FabricRoom: DurableObjectNamespace<import('./fabricman/room').FabricRoom>
  WhotRoom: DurableObjectNamespace<import('./whot/room').WhotRoom>
}
