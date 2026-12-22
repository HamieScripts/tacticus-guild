# Static documents with runtime data

Publish generated HTML documents on GitHub Pages and use ordinary links between views, rather than a client-side router. Each document starts in a loading state and fetches its data at runtime, so database updates do not require a deploy; query parameters capture shareable selections, filters, and sort order.

Only completed War Archives are imported into Supabase; live war captures are not supported. Unfinished views can be omitted from navigation but are not access-restricted.