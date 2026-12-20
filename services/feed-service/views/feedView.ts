export function formatFeedList(
  feeds: Record<string, any>[],
  getRunsFn: (feedId: string, orgId: string) => Record<string, any>[],
  getMappingFn: (feedId: string) => Record<string, string> | null
) {
  return feeds.map((f) => ({
    id: f.id,
    name: f.name,
    format: f.format,
    schedule_hours: f.schedule_hours,
    status: f.status,
    last_row_count: f.last_row_count,
    mapping: getMappingFn(f.id),
    runs: getRunsFn(f.id, f.organization_id).map((r) => ({
      run_id: r.id,
      kind: r.kind,
      mode: r.mode,
      rows: r.rows_total,
      accepted: r.rows_accepted,
      changed: r.rows_changed,
      rejected_count: r.rows_rejected,
      status: r.status,
      stop_reason: r.stop_reason,
      created_at: r.created_at,
      errors_file: r.rows_rejected > 0 ? `/api/v1/files/errors/${r.id}` : null
    }))
  }));
}
