# Static documents with runtime data

Publish generated HTML documents on GitHub Pages and use ordinary links between views, rather than a client-side router. Each document starts in a loading state and fetches its data at runtime, so database updates do not require a deploy; query parameters capture shareable selections, filters, and sort order.

Only completed War Archives are imported into Supabase; live war captures are not supported. Production navigation and the home page expose Guild Wars, Guild Raid, and Report Cards. Guild Teams and Player Stats remain visible in local development and directly reachable in production, but are omitted from production navigation.

Raid summary reads retry transient server errors (500, 502, 503, 504) at most twice, with a short backoff. Persistent failures still surface in the page's error state rather than producing empty reports.

Headers show the page title and primary navigation, not the Viewed Guild name. Guild selection remains available in the user menu, and the browser title retains the Viewed Guild name.