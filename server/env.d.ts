interface Env {
  ASSETS: Fetcher
  EVENTS?: AnalyticsEngineDataset // optional: see .env.example
  Group: DurableObjectNamespace<import('./group').Group>
  Lobby: DurableObjectNamespace<import('./lobby').Lobby>
  StitchRoom: DurableObjectNamespace<import('./stitchfour/room').StitchRoom>
  WhotRoom: DurableObjectNamespace<import('./whot/room').WhotRoom>
}
