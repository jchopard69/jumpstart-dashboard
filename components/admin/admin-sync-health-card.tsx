import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { fetchAdminSyncHealth } from "@/lib/admin-sync-health";

const labels = {
  pending: "En attente", running: "En cours", partial: "Partiels", failed: "En échec", success: "Réussis",
} as const;

type Health = Awaited<ReturnType<typeof fetchAdminSyncHealth>>;

export function AdminSyncHealthCard({ alerts, source, summary }: Health) {
  const fallback = source === "sync_logs_fallback";
  return (
    <>
      <Card className="card-surface space-y-4 p-6">
        <h2 className="section-title">Comptes &amp; tokens à reconnecter</h2>
        {!alerts ? <Badge variant="warning">Vérification indisponible</Badge>
          : !alerts.length && <Badge variant="success">Aucune reconnexion nécessaire</Badge>}
        {alerts?.map(alert => (
          <div key={alert.accountId} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm">
            <div className="space-y-1">
              <Badge variant={alert.severity === "critical" ? "danger" : "warning"}>
                {alert.severity === "critical" ? "Critique" : "À anticiper"}
              </Badge>
              <p className="font-semibold">{alert.tenantName} · {alert.platform} · {alert.accountName}</p>
              <p>{alert.reason} ({alert.authStatus})</p>
            </div>
            <a className="font-medium underline underline-offset-4" href={alert.href}>{alert.actionLabel}</a>
          </div>
        ))}
      </Card>
      <Card className="card-surface min-w-0 space-y-4 p-6 text-sm">
        <h2 className="section-title">File de synchronisation (sync_jobs)</h2>
        {fallback && <p className="rounded-lg bg-muted p-3 text-muted-foreground">
          La migration 0014_sync_jobs.sql semble en attente. Les données proviennent de sync_logs, sans suivi des reprises.
        </p>}
        {!summary ? <Badge variant="warning">Suivi indisponible</Badge> : (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {(Object.keys(labels) as Array<keyof typeof labels>).map(key => (
                <div key={key} className="rounded-xl bg-muted/50 p-3">
                  <dt>{labels[key]}</dt>
                  <dd className="text-xl font-semibold tabular-nums">{fallback && key === "pending" ? "N/D" : summary.counts[key]}</dd>
                </div>
              ))}
            </dl>
            {summary.blocked > 0 && (
              <p role="alert" className="rounded-xl bg-red-50 p-3 font-semibold text-red-800">
                Synchronisations bloquées ({summary.blocked}) · Bail expiré ou exécution de plus de 30 minutes.
              </p>
            )}
            {summary.watchJobs.length > 0 && (
              <div className="max-h-96 overflow-auto">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-background">
                    <tr>{["Client", "Compte", "État", "Tentatives", "Prochaine reprise", "Dernière erreur"].map(title =>
                      <th key={title} className="p-2">{title}</th>
                    )}</tr>
                  </thead>
                  <tbody>
                    {summary.watchJobs.map(job => (
                      <tr key={job.id} className="border-t align-top [&>td]:p-2">
                        <td><a className="underline" href={`/admin/clients/${job.tenant_id}`}>{job.tenantName}</a></td>
                        <td>{job.platform} · {job.accountName}</td>
                        <td><Badge variant={job.blockedReason || job.status === "failed" ? "danger" : "warning"}>
                          {job.blockedReason ?? (job.status === "failed" ? "Échec" : job.status === "partial" ? "Partiel" :
                            job.status === "running" ? "Reprise en cours" : "Reprise prévue")}
                        </Badge></td>
                        <td>{fallback ? "N/D" : `${job.attempts}/${job.max_attempts}`}</td>
                        <td>{job.status === "queued" && job.next_attempt_at
                          ? new Date(job.next_attempt_at).toLocaleString("fr-FR", { timeZone: "Europe/Paris", timeZoneName: "short" })
                          : "N/D"}</td>
                        <td className="min-w-48 break-words [overflow-wrap:anywhere]">{job.last_error || "Aucune"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Card>
    </>
  );
}
