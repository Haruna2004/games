interface Env {
  ASSETS: Fetcher
  EVENTS?: AnalyticsEngineDataset // optional: see .env.example
  Group: DurableObjectNamespace<import('./group').Group>
  Lobby: DurableObjectNamespace<import('./lobby').Lobby>
  StitchRoom: DurableObjectNamespace<import('./stitchfour/room').StitchRoom>
  LudoRoom: DurableObjectNamespace<import('./table/rooms').LudoRoom>
  ChessRoom: DurableObjectNamespace<import('./table/rooms').ChessRoom>
  PatchwordsRoom: DurableObjectNamespace<import('./table/rooms').PatchwordsRoom>
  WhotRoom: DurableObjectNamespace<import('./whot/room').WhotRoom>
}
