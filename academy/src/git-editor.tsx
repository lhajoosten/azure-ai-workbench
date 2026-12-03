/** Workbench write actions are explicit and use the learner's existing local Git setup. */
import { useEffect, useRef, useState } from 'react';
import { Code2, GitBranch, GitCommitHorizontal } from 'lucide-react';
import { Badge, Button, Card } from './components/study-primitives';
import {
  commitFile,
  inspect,
  localGitSurface,
  openFile,
  pushHead,
  saveFile,
  showDiff,
  type EditorFile,
  type GitStatus,
  type ReviewDiff,
} from './git-client.ts';
import {
  contextChanged,
  draftByteBudget,
  FILE_BYTE_LIMIT,
  reviewClipboardText,
} from './git-editor-state';

function explain(error: unknown): string {
  const c = error instanceof Error ? error.message : 'git_unavailable';
  const hints: Readonly<Record<string, string>> = {
    git_editor_disabled: 'Start the local Academy with --workbench-repo.',
    path_not_allowed: 'Choose an allowed practice file such as src/main.py or tests/test_api.py.',
    invalid_path: 'Choose an allowed relative practice path.',
    file_revision_conflict:
      'The file changed on disk. Your draft is still here. Copy any edits you want to keep before reloading.',
    file_too_large: 'The service rejected this file size. Reduce the draft and try again.',
    push_head_conflict: 'The branch has changed. Review the current commit before pushing.',
    index_not_clean: 'There are staged changes. Handle those first with your normal Git tools.',
    practice_branch_required:
      'Create a local branch under practice/ or academy/. The Academy does not switch branches.',
    no_file_changes: 'There are no new changes to commit.',
    conventional_title_required:
      'Use a Conventional Commit, such as feat(api): add health endpoint.',
    git_command_rejected:
      'Git rejected the operation. Check your GitHub credentials, remote and hooks. No force operation was attempted.',
    safe_filesystem_unavailable:
      'Use WSL2, Linux or macOS for editing. The local Academy can run without the Git editor.',
    commit_created_review_required:
      'Git may have created a commit, but it differs from the review. Check the branch and index with your normal Git tools before proceeding.',
    git_unavailable: 'The local Git service is not responding.',
  };
  return (
    hints[c] ||
    'Git could not complete the operation (' +
      (/^[a-z_]+$/.test(c) ? c : 'unknown') +
      '). Check the checkout and try again.'
  );
}

/** Treat the current edit, observed diff and remote action as independent states. */
export function GitEditor() {
  const local = localGitSurface(location.hostname);
  const [status, setStatus] = useState<GitStatus | null>(null);
  const [file, setFile] = useState<EditorFile | null>(null);
  const [path, setPath] = useState('');
  const [draft, setDraft] = useState('');
  const [diff, setDiff] = useState<ReviewDiff | null>(null);
  const [message, setMessage] = useState('');
  const [feedback, setFeedback] = useState('');
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [pushConfirm, setPushConfirm] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [reloadConfirm, setReloadConfirm] = useState(false);
  const runRef = useRef<AbortController | null>(null);
  const dirty = file !== null && draft !== file.content;
  const budget = draftByteBudget(draft);
  useEffect(() => {
    if (!dirty) return;
    function warnBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [dirty]);
  useEffect(() => {
    if (!local) return;
    const c = new AbortController();
    inspect(c.signal)
      .then((value) => {
        if (!c.signal.aborted) setStatus(value);
      })
      .catch((error) => {
        if (!c.signal.aborted) setFailure(explain(error));
      });
    return () => {
      c.abort();
      runRef.current?.abort();
    };
  }, [local]);
  function run(action: (signal: AbortSignal) => Promise<void>) {
    if (runRef.current) return;
    const c = new AbortController();
    runRef.current = c;
    setBusy(true);
    setFeedback('');
    setFailure('');
    setPushConfirm(false);
    action(c.signal)
      .catch((error) => {
        if (c.signal.aborted) return;
        if (error instanceof Error && error.message === 'file_revision_conflict') {
          setRecovery(true);
          setDiff(null);
        }
        if (error instanceof Error && error.message === 'push_head_conflict') setDiff(null);
        setFailure(explain(error));
      })
      .finally(() => {
        if (runRef.current === c) runRef.current = null;
        if (!c.signal.aborted) setBusy(false);
      });
  }
  async function load(pathValue: string, signal: AbortSignal) {
    const value = await openFile(pathValue, signal);
    setFile(value);
    setPath(value.path);
    setDraft(value.content);
    setDiff(null);
    setRecovery(false);
    setReloadConfirm(false);
  }
  function refresh() {
    run(async (signal) => {
      setDiff(null);
      setReloadConfirm(false);
      const current = await inspect(signal);
      setStatus(current);
      if (file && status && contextChanged(status, current)) {
        setRecovery(true);
        setFeedback(
          'Branch or HEAD changed. The editor text is preserved; reload the file before writing.',
        );
      } else {
        setFeedback('Git snapshot refreshed. Editor text unchanged.');
      }
    });
  }
  function requestReload() {
    if (!file) return;
    if (dirty) {
      setReloadConfirm(true);
      return;
    }
    run((signal) => load(file.path, signal));
  }
  if (!local)
    return (
      <Card className="git-editor">
        <h3>
          <Code2 size={19} /> Code workspace
        </h3>
        <p>
          Available in the local Academy. The hosted site cannot access your checkout or GitHub
          credentials.
        </p>
      </Card>
    );
  if (!status || (!status.enabled && !file))
    return (
      <Card className="git-editor">
        <h3>
          <Code2 size={19} /> Local Git workspace
        </h3>
        <p>Connect your practice checkout at startup:</p>
        <pre>
          <code>python server.py --workbench-repo /path/to/azure-ai-workbench</code>
        </pre>
        <p>
          Work on your own branch under <code>practice/</code> or <code>academy/</code>.
        </p>
        <Button onClick={refresh} disabled={busy || (!status && !failure)}>
          Refresh Git snapshot
        </Button>
        {failure && (
          <p role="alert" className="bad">
            {failure}
          </p>
        )}
      </Card>
    );
  return (
    <Card className="git-editor">
      <div className="row spread">
        <h3>
          <Code2 size={19} /> Code workspace
        </h3>
        <Badge>
          <GitBranch size={13} /> {status.branch || 'No active branch'}
        </Badge>
      </div>
      <section className="row" aria-label="Git snapshot">
        <span>
          HEAD{' '}
          <code title={status.head ?? undefined}>{status.head?.slice(0, 7) ?? 'Unavailable'}</code>
        </span>
        <span>
          Index: {status.enabled ? (status.indexClean ? 'Clean' : 'Staged changes') : 'Unavailable'}
        </span>
        <Button disabled={busy} onClick={refresh}>
          Refresh Git snapshot
        </Button>
      </section>
      {!status.canWrite && (
        <p className="muted">
          Read only. Writing requires a practice branch and a clean Git index.
        </p>
      )}
      <form
        className="row"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!path.trim() || dirty || busy || !status.enabled) return;
          run((signal) => load(path.trim(), signal));
        }}
      >
        <label htmlFor="git-path">Practice file</label>
        <input
          id="git-path"
          list="git-paths"
          value={path}
          onChange={(ev) => setPath(ev.target.value)}
          placeholder="src/main.py"
          required
          maxLength={240}
        />
        <datalist id="git-paths">
          {status.files.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </datalist>
        <Button type="submit" disabled={busy || dirty || !status.enabled}>
          Open or create
        </Button>
      </form>
      {file && (
        <div className="section">
          <label htmlFor="git-code">
            Contents of <code>{file.path}</code>
          </label>
          <textarea
            className="code-editor"
            id="git-code"
            value={draft}
            onChange={(ev) => {
              setDraft(ev.target.value);
              setDiff(null);
            }}
            spellCheck={false}
            readOnly={!status.canWrite || busy}
            aria-describedby="git-byte-budget"
            aria-invalid={!budget.canSave}
          />
          <p
            id="git-byte-budget"
            className={budget.canSave ? 'muted' : 'bad'}
            role={budget.canSave ? undefined : 'alert'}
          >
            {budget.size.toLocaleString('en-US')} / {FILE_BYTE_LIMIT.toLocaleString('en-US')} UTF-8
            bytes.
            {budget.canSave
              ? ''
              : ' Remove at least ' +
                (-budget.remaining).toLocaleString('en-US') +
                ' bytes to save.'}
          </p>
          {recovery && (
            <div className="section">
              <p>
                Reload the on-disk file before saving or reviewing. Copy any draft text you want to
                keep first.
              </p>
              <Button disabled={busy} onClick={requestReload}>
                Reload on-disk file
              </Button>
              {reloadConfirm && (
                <div className="row">
                  <span>Reloading replaces your unsaved editor text.</span>
                  <Button disabled={busy} onClick={() => run((signal) => load(file.path, signal))}>
                    Discard draft and reload
                  </Button>
                  <Button disabled={busy} onClick={() => setReloadConfirm(false)}>
                    Keep draft
                  </Button>
                </div>
              )}
            </div>
          )}
          <div className="row">
            <Button
              className="primary"
              disabled={!status.canWrite || busy || !dirty || !budget.canSave || recovery}
              onClick={() =>
                run(async (signal) => {
                  const updated = await saveFile({ ...file, content: draft }, signal);
                  setFile(updated);
                  setDraft(updated.content);
                  setDiff(null);
                  setFeedback('File saved locally. Not committed yet.');
                })
              }
            >
              Save file
            </Button>
            <Button
              disabled={busy || dirty || recovery || !status.enabled}
              onClick={() =>
                run(async (signal) => {
                  setDiff(await showDiff(file.path, signal));
                })
              }
            >
              Review diff
            </Button>
          </div>
        </div>
      )}
      {diff && (
        <div className="git-review">
          <h4>Changes against HEAD</h4>
          <pre className="git-diff">
            <code>{diff.diff || 'No changes'}</code>
          </pre>
          {!!diff.diff && (
            <Button
              disabled={busy}
              onClick={async () => {
                setFeedback('');
                setFailure('');
                const text = reviewClipboardText(diff.diff);
                if (text === null) {
                  setFailure(
                    'Copy blocked: the diff appears to contain a credential. Remove it before sharing.',
                  );
                  return;
                }
                try {
                  await navigator.clipboard.writeText(text);
                  setFeedback(
                    'Copied the reviewed diff only. Check it for secrets before sharing.',
                  );
                } catch {
                  setFailure(
                    'Clipboard access failed. Review the diff for secrets before copying manually.',
                  );
                }
              }}
            >
              Copy reviewed diff
            </Button>
          )}
          {!!diff.diff && (
            <form
              className="row"
              onSubmit={(ev) => {
                ev.preventDefault();
                if (!status.canWrite || dirty || recovery || busy) return;
                run(async (signal) => {
                  const result = await commitFile(diff, message.trim(), signal);
                  setStatus(await inspect(signal));
                  setDiff(null);
                  setMessage('');
                  setFeedback('Commit ' + result.head.slice(0, 7) + ' created. Not pushed yet.');
                });
              }}
            >
              <label htmlFor="git-message">Commit message</label>
              <input
                id="git-message"
                value={message}
                onChange={(ev) => setMessage(ev.target.value)}
                required
                maxLength={140}
                placeholder="feat(api): add health endpoint"
              />
              <Button
                disabled={busy || dirty || recovery || !status.canWrite || !message.trim()}
                type="submit"
              >
                <GitCommitHorizontal size={16} /> Commit this file
              </Button>
            </form>
          )}
        </div>
      )}
      <div className="row section">
        <Button
          disabled={busy || !status.canWrite || !status.head || dirty || recovery}
          onClick={() => {
            setPushConfirm(true);
            setFailure('');
          }}
        >
          Push current branch
        </Button>
        {pushConfirm && !dirty && !recovery && status.canWrite && status.head && (
          <div className="row">
            <span>
              To <code>origin/{status.branch}</code> · HEAD {status.head.slice(0, 7)}. This also
              sends earlier unpushed commits on the branch.
            </span>
            <Button
              className="primary"
              onClick={() => {
                const expected = status.head;
                if (!expected) return;
                run(async (signal) => {
                  const result = await pushHead(expected, signal);
                  setStatus(await inspect(signal));
                  setFeedback('Pushed to origin/' + result.branch + '.');
                });
              }}
            >
              Confirm push
            </Button>
            <Button onClick={() => setPushConfirm(false)}>Cancel</Button>
          </div>
        )}
      </div>
      {dirty && <p className="muted">Unsaved text will not be committed.</p>}
      {busy && <output>Git operation in progress…</output>}
      {feedback && <output>{feedback}</output>}
      {failure && (
        <p role="alert" className="bad">
          {failure}
        </p>
      )}
    </Card>
  );
}
