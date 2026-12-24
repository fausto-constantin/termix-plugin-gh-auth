import { GitBranch, Github, RefreshCw, Download } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation, type TabProps, type TermixApp } from "@termix-ssh/plugin-sdk/frontend";

const TAB_ID = "workspace";

interface AuthStatus {
  configured: boolean;
  authenticated: boolean;
  login?: string;
  error?: string;
}
interface Repository {
  repository: string;
  path: string;
}
interface RemoteRepository {
  nameWithOwner: string;
  description: string | null;
  isPrivate: boolean;
  url: string;
}

function createTab(app: TermixApp) {
  return function GitHubAuthTab({ isVisible }: TabProps) {
    const { t } = useTranslation();
    const [status, setStatus] = useState<AuthStatus | null>(null);
    const [repositories, setRepositories] = useState<Repository[]>([]);
    const [remoteRepositories, setRemoteRepositories] = useState<RemoteRepository[]>([]);
    const [failed, setFailed] = useState(false);
    const [loading, setLoading] = useState(false);
    const [cloning, setCloning] = useState<string | null>(null);
    const [notice, setNotice] = useState("");

    const load = useCallback(async () => {
      setLoading(true);
      try {
        const [auth, local] = await Promise.all([
          app.api.get<AuthStatus>("/status"),
          app.api.get<{ repositories: Repository[] }>("/repositories"),
        ]);
        setStatus(auth.data);
        setRepositories(local.data.repositories);
        if (auth.data.authenticated) {
          const remote = await app.api.get<{ repositories: RemoteRepository[] }>("/remote-repositories?limit=50");
          setRemoteRepositories(remote.data.repositories);
        } else {
          setRemoteRepositories([]);
        }
        setFailed(false);
      } catch {
        setFailed(true);
      } finally {
        setLoading(false);
      }
    }, [app]);

    useEffect(() => {
      if (isVisible) void load();
    }, [isVisible, load]);

    const clone = async (repository: string) => {
      setCloning(repository);
      setNotice("");
      try {
        const { data } = await app.api.post<{ summary?: string; status?: string; approvalId?: string; error?: string }>("/repositories/clone", { repository });
        setNotice(data.approvalId ? t("tab.clonePending") : data.error ?? data.summary ?? t("tab.cloneComplete"));
        await load();
      } catch {
        setNotice(t("tab.cloneError"));
      } finally {
        setCloning(null);
      }
    };

    const localNames = new Set(repositories.map((repo) => repo.repository));

    return (
      <div className="flex flex-col gap-4 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Github className="h-5 w-5" />
            <h2 className="text-lg font-semibold">{t("tab.title")}</h2>
          </div>
          <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded border border-border px-3 py-2 text-sm disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            {t("tab.refresh")}
          </button>
        </div>

        <section className="rounded border border-border p-3">
          <div className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-full ${status?.authenticated ? "bg-green-500" : "bg-amber-500"}`} />
            <h3 className="font-medium">{t("tab.connection")}</h3>
          </div>
          {!status && !failed && <p className="mt-2 text-sm text-muted-foreground">{t("tab.loading")}</p>}
          {status?.authenticated && <p className="mt-2 text-sm">{t("tab.connectedAs", { login: status.login })}</p>}
          {status && !status.authenticated && <p className="mt-2 text-sm text-muted-foreground">{status.error ?? t("tab.notConnected")}</p>}
          {failed && <p className="mt-2 text-sm text-destructive">{t("tab.error")}</p>}
        </section>

        {notice && <p role="status" className="rounded border border-border p-3 text-sm">{notice}</p>}

        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4" />
            <h3 className="font-medium">{t("tab.repositories")}</h3>
            <span className="text-xs text-muted-foreground">({repositories.length})</span>
          </div>
          {repositories.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("tab.empty")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border rounded border border-border">
              {repositories.map((repo) => (
                <li key={repo.repository} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="font-mono text-sm">{repo.repository}</span>
                  <span className="text-xs text-muted-foreground">{repo.path}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {status?.authenticated && (
          <section className="flex flex-col gap-2">
            <h3 className="font-medium">{t("tab.available")}</h3>
            {remoteRepositories.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("tab.noRemote")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border rounded border border-border">
                {remoteRepositories.map((repo) => (
                  <li key={repo.nameWithOwner} className="flex items-center justify-between gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <p className="font-mono text-sm">{repo.nameWithOwner}</p>
                      {repo.description && <p className="truncate text-xs text-muted-foreground">{repo.description}</p>}
                    </div>
                    <button type="button" disabled={Boolean(cloning) || localNames.has(repo.nameWithOwner)} onClick={() => void clone(repo.nameWithOwner)} className="inline-flex shrink-0 items-center gap-1 rounded border border-border px-2 py-1 text-xs disabled:opacity-50">
                      <Download className="h-3.5 w-3.5" />
                      {localNames.has(repo.nameWithOwner) ? t("tab.cloned") : cloning === repo.nameWithOwner ? t("tab.cloning") : t("tab.clone")}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    );
  };
}

export function activate(app: TermixApp): void {
  app.registerRailItem({ id: TAB_ID, icon: GitBranch, titleKey: "tab.title", kind: "tab", permission: "use" });
  app.registerTab(TAB_ID, createTab(app), { icon: GitBranch, titleKey: "tab.title", singleton: true, hostless: true });
}
