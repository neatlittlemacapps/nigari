#!/usr/bin/env -S node --no-warnings
// A code file is not changed before the code graph was asked about it.
//
//   (as a hook)                                    # .claude/settings.json, one event on stdin
//   node .claude/hooks/graph-first.mjs --self-test # the story at the bottom, in a throwaway repository
//
// The rule was an instruction (AGENTS.md, .claude/rules/codegraph.md), and the
// one check, scripts/check-pr-codegraph.mjs, reads the pull request, which can
// be written from queries run after the work. In the busiest hour of spec 035's
// slice 8 a session asked the graph once and opened source files 66 times; it
// said so only when the owner asked (2026-12-28).
//
// What it does, per session:
//   - It remembers which files the graph was asked about: those an answer shows
//     (a source block, a caller, a blast radius), and those a query names.
//     `codegraph explore`, `callers`, `callees`, `impact`, `node` in the shell
//     count as the MCP tool does, by what the shell printed.
//   - Edit and Write on any other code file are refused, with the query to run.
//   - A shell command can change files in ways no pattern foretells (sed, a
//     Python script), so its changes are found afterwards, from git. The files
//     are owed a question: until it is asked, `git commit` is refused, and so is
//     finishing.
//   - A compacted conversation starts over: its answers are no longer there.
//
// What it lets through: a machine without a graph (it is each person's
// decision), files the index does not know, and a new file once the graph was
// asked anything. It shows that the graph was asked, not that the answer was
// used, and it does not guard against somebody out to deceive it.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CODE = /\.(go|tsx?|[mc]?js)$/;
const PATH = '[\\w@.+/-]+\\.(?:go|tsx?|[mc]?js)';
const ASKS = /(?:^|[\s;&|(])codegraph\s+(?:explore|callers|callees|impact|node)\s+([^|;&\n]*)/g;
const COMMITS = /(?:^|[\s;&|(])git\s+(?:-\S+\s+(?:[^\s-]\S*\s+)?)*commit\b/;

/** The files a graph's answer is about, by the shapes only it prints. */
export function shownIn(answer) {
  // Below this line it lists names it did not show.
  const text = answer.split('**Not shown above')[0];
  const found = new Set();
  for (const shape of [
    `\\*\\*\`(${PATH})\`\\*\\*`, // explore: a source block
    `\\((${PATH}):\\d+\\)`, // explore: the blast radius
    ` — (${PATH}):\\d+`, // callers, impact: a definition
    `^\\s+(${PATH}):\\d+$`, // callers: one of them
    `^(${PATH})\\n {2}\\w+ +\\S+:\\d+$`, // impact: a file and what is in it
  ])
    for (const m of text.matchAll(new RegExp(shape, 'gm'))) found.add(m[1]);
  return [...found];
}

/** The file names in a query: a path, or its last part. */
export const namedIn = (query) => [...query.matchAll(new RegExp(PATH, 'g'))].map((m) => m[0]);

const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);

function session(root, id) {
  const git = (...args) => {
    try {
      return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 });
    } catch {
      return '';
    }
  };
  // Lines are only ever added: tools run side by side, and so do their hooks.
  const log = join(process.env.TMPDIR || tmpdir(), `nigari-graph-${String(id).replace(/[^\w-]/g, '')}.jsonl`);
  const add = (event) => appendFileSync(log, `${JSON.stringify(event)}\n`);
  const state = () => {
    const s = { asked: new Set(), any: false, named: new Set(), made: new Set(), owed: new Set(), seen: new Map(), moves: null, tries: 0 };
    if (!existsSync(log)) return s;
    for (const line of readFileSync(log, 'utf8').split('\n').filter(Boolean)) {
      const e = JSON.parse(line);
      if (e.reset) {
        s.asked.clear();
        s.named.clear();
        s.any = false;
      }
      if (e.asked) {
        s.any = true;
        for (const f of e.asked) s.asked.add(f);
        for (const n of e.named) s.named.add(n);
      }
      for (const f of e.made ?? []) s.made.add(f);
      for (const f of e.owed ?? []) s.owed.add(f);
      for (const [f, hash] of Object.entries(e.seen ?? {})) s.seen.set(f, hash);
      if (e.moves !== undefined) s.moves = e.moves;
      if (e.tries !== undefined) s.tries = e.tries;
    }
    return s;
  };
  const isAsked = (s, file) => s.asked.has(file) || [...s.named].some((n) => file === n || file.endsWith(`/${n}`)) || (s.any && s.made.has(file));

  let index;
  /** Whether the graph can answer for it. */
  const known = async (file) => {
    if (index === undefined) {
      try {
        const { DatabaseSync } = await import('node:sqlite');
        index = new DatabaseSync(join(root, '.codegraph/codegraph.db'), { readOnly: true }).prepare('SELECT 1 FROM files WHERE path = ?');
      } catch {
        index = null;
      }
    }
    return index ? !!index.get(file) : true;
  };

  /** The code files as they are now, where they differ from the last commit,
   *  and those of commits made here since the last look: file → hash of its
   *  content. HEAD's own log says which: a pull, a merge or another branch
   *  brings other people's. Counted by its lines, `moves` at the last look; by
   *  the clock, a commit in the same second would be on both sides. */
  const changed = (before) => {
    const now = new Map();
    const made = new Set();
    const moves = git('log', '-g', '--format=%H %gs', 'HEAD').split('\n').filter(Boolean);
    for (const line of moves.slice(0, Math.max(0, moves.length - (before ?? moves.length)))) {
      const commit = line.match(/^(\w+) commit(?: \((?:amend|initial)\))?:/)?.[1];
      if (!commit) continue;
      for (const f of git('diff-tree', '-r', '--root', '--no-commit-id', '--no-renames', commit).split('\n')) {
        const [, hash, how, file] = f.match(/^:\S+ \S+ \S+ (\S+) (\w)\t(.*)$/) ?? [];
        if (!file || !CODE.test(file) || how === 'D' || now.has(file)) continue;
        now.set(file, hash);
        if (how === 'A') made.add(file);
      }
    }
    const fresh = git('ls-files', '--others', '--exclude-standard').split('\n').concat(git('diff', '--name-only', '--no-renames', '--diff-filter=A', 'HEAD').split('\n'));
    for (const f of fresh) if (CODE.test(f)) made.add(f);
    const dirty = [...new Set([...git('diff', '--name-only', '--no-renames', '--diff-filter=d', 'HEAD').split('\n'), ...fresh])].filter((f) => CODE.test(f) && existsSync(join(root, f)));
    if (dirty.length) git('hash-object', '--no-filters', ...dirty.map((f) => join(root, f))).trim().split('\n').forEach((hash, i) => now.set(dirty[i], hash));
    return { now, made, moves: moves.length };
  };

  return {
    log,
    known,
    reset: () => add({ reset: true }),
    ask: (query, answer) => add({ asked: shownIn(answer), named: namedIn(query).filter((n) => answer.includes(basename(n))) }),
    /** Looks at the files again; `owe`: a change nobody asked about is owed. */
    async look(owe) {
      const before = state();
      const { now, made, moves } = changed(before.moves);
      const seen = [...now].filter(([f, hash]) => before.seen.get(f) !== hash);
      const event = { moves, seen: Object.fromEntries(seen), made: [...made].filter((f) => !before.made.has(f)), owed: [] };
      if (owe && before.moves !== null) {
        const s = { ...before, made: new Set([...before.made, ...made]) };
        for (const [f] of seen) if (!isAsked(s, f) && (made.has(f) || (await known(f)))) event.owed.push(f);
      }
      add(event);
      return event.owed;
    },
    started: () => state().moves !== null,
    owed: () => {
      const s = state();
      return [...s.owed].filter((f) => existsSync(join(root, f)) && !isAsked(s, f));
    },
    async mayEdit(file) {
      const s = state();
      if (isAsked(s, file)) return true;
      if (!existsSync(join(root, file))) return s.any;
      return !(await known(file));
    },
    tries: (n) => (n === undefined ? state().tries : add({ tries: n })),
  };
}

const query = (files) => `codegraph explore "${files.slice(0, 6).join(' ')}"`;
const HOW = 'The MCP tool codegraph_explore with the same words counts too. Read what it says about callers and blast radius before going on (.claude/rules/codegraph.md).';

/** One hook event: null when all is well, or what to tell the agent. */
export async function answer(event, root) {
  const { hook_event_name: name, tool_name: tool = '', tool_input: input = {} } = event;
  // At the start the graph may still be being built (codegraph.sh runs beside
  // this), and what was changed before the session is noted all the same.
  if (name !== 'SessionStart' && !existsSync(join(root, '.codegraph/codegraph.db'))) return null;
  const s = session(root, event.session_id ?? 'none');

  if (name === 'SessionStart') {
    if (event.source === 'compact') s.reset();
    await s.look(false);
    return null;
  }
  if (name === 'PreToolUse' && tool === 'Bash') {
    // A session older than this hook: from here on.
    if (!s.started()) await s.look(false);
    if (!COMMITS.test(input.command ?? '')) return null;
    await s.look(true);
    const owed = s.owed();
    return owed.length ? `Not committed: the code graph was not asked about ${owed.join(', ')}, changed in this session. Run first: ${query(owed)}. ${HOW}` : null;
  }
  if (name === 'PreToolUse') {
    const given = input.file_path;
    if (!given) return null;
    // A link in the way (macOS' /tmp) must not make it look like elsewhere.
    const whole = resolve(event.cwd ?? root, given);
    const real = existsSync(dirname(whole)) ? join(realpathSync(dirname(whole)), basename(whole)) : whole;
    const file = relative(realpathSync(root), real);
    if (file.startsWith('..') || isAbsolute(file) || !CODE.test(file)) return null;
    if (await s.mayEdit(file)) return null;
    return existsSync(real)
      ? `Not changed: the code graph was not asked about ${file} in this session. Run first: ${query([file])}. ${HOW}`
      : `Not made: the code graph was not asked anything in this session, and ${file} is new. Ask it about the area the file belongs to: codegraph explore "<symbols or question>". ${HOW}`;
  }
  if (name === 'PostToolUse' || name === 'PostToolUseFailure') {
    const said = strings(event.tool_response).join('\n');
    if (tool.startsWith('mcp__codegraph__')) s.ask(strings(input).join(' '), said);
    if (tool === 'Bash') {
      const asked = [...(input.command ?? '').matchAll(ASKS)].map((m) => m[1]);
      if (asked.length && said.trim()) s.ask(asked.join(' '), said);
    }
    const owed = await s.look(true);
    return owed.length ? `The code graph was not asked about ${owed.join(', ')} before this changed it. Ask now, and check the change against the answer: ${query(owed)}. Until then nothing can be committed and the work cannot be finished. ${HOW}` : null;
  }
  if (name === 'Stop' || name === 'SubagentStop') {
    await s.look(true);
    const owed = s.owed();
    if (!owed.length) return s.tries() ? (s.tries(0), null) : null;
    const why = `The code graph was not asked about ${owed.join(', ')}, changed in this session. Run: ${query(owed)}. ${HOW}`;
    // As stop-gate.sh: three times, then the person is told instead.
    if (s.tries() >= 3) {
      s.tries(0);
      return { person: why };
    }
    s.tries(s.tries() + 1);
    return why;
  }
  return null;
}

async function selfTest() {
  const { DatabaseSync } = await import('node:sqlite');
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'graph-first-')));
  process.env.TMPDIR = temp;
  const root = join(temp, 'repo');
  mkdirSync(join(root, '.codegraph'), { recursive: true });
  const git = (...args) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' });
  const put = (file, text) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  let count = 0;
  let failed = 0;
  const check = (what, got, want) => {
    count++;
    if (!!got === want) return;
    failed++;
    console.error(`self-test: ${what}: expected ${want ? 'to be stopped' : 'to pass'}, got ${JSON.stringify(got)}`);
  };
  let id = 's1';
  const send = (event) => answer({ session_id: id, cwd: root, ...event }, root);
  const edit = (file) => send({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: join(root, file) } });
  const shell = (command, stdout = '') => send({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '' } });
  const commit = (command = 'git commit -m x') => send({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });
  const stop = () => send({ hook_event_name: 'Stop' });
  try {
    git('init', '-q');
    for (const f of ['a.go', 'web/b.tsx', 'web/c.ts', 'web/d.ts', 'web/e.mjs', 'odd.js']) put(f, '1\n');
    put('notes.md', '1\n');
    git('add', '.', ':!.codegraph');
    git('commit', '-qm', 'one');
    put('.git/info/exclude', '.codegraph/\n');
    check('no graph on this machine', await edit('a.go'), false);
    const db = new DatabaseSync(join(root, '.codegraph/codegraph.db'));
    db.exec('CREATE TABLE files (path TEXT PRIMARY KEY)');
    for (const f of ['a.go', 'web/b.tsx', 'web/c.ts', 'web/d.ts', 'web/e.mjs']) db.prepare('INSERT INTO files VALUES (?)').run(f);
    db.close();

    await send({ hook_event_name: 'SessionStart', source: 'startup' });
    check('an edit before asking', await edit('a.go'), true);
    check('a new file before asking anything', await edit('web/new.ts'), true);
    check('text is no code', await edit('notes.md'), false);
    check('a file the graph does not know', await edit('odd.js'), false);
    check('a file outside the repository', await edit('../x.go'), false);
    check('a grep that prints the file is no question', await shell('grep -n x a.go', 'a.go:1:x'), false);
    check('so the edit still waits', await edit('a.go'), true);

    await send({ hook_event_name: 'PostToolUse', tool_name: 'mcp__codegraph__codegraph_explore', tool_input: { query: 'how does a work' }, tool_response: [{ type: 'text', text: '**`a.go`** — a(function)\n\n**Not shown above**\n- (web/c.ts:3)' }] });
    check('an answer that shows the file', await edit('a.go'), false);
    check('a new file once asked', await edit('web/new.ts'), false);
    check('a name listed as not shown', await edit('web/c.ts'), true);
    await shell('codegraph callers b | head', 'Callers of "b" (1):\n\nfunction b (tsx) — web/b.tsx:4\nfunction    D\n  web/d.ts:7\n');
    check('a definition in callers', await edit('web/b.tsx'), false);
    check('a caller', await edit('web/d.ts'), false);
    await shell('codegraph explore "web/c.ts" >/dev/null');
    check('an answer thrown away', await edit('web/c.ts'), true);

    put('web/c.ts', '2\n');
    check('a shell edit nobody asked about', await shell("sed -i 's/1/2/' web/c.ts"), true);
    check('is said once', await shell('ls'), false);
    check('cannot be committed', await commit(), true);
    check('nor with options before it', await commit('cd x && git -c user.name=t commit -q'), true);
    check('git log is free', await commit('git log --grep commit'), false);
    check('nor finished', await stop(), true);
    await shell('codegraph explore "c.ts"', '**`web/c.ts`** — c(function)');
    check('asked: committed', await commit(), false);
    check('asked: finished', await stop(), false);
    git('commit', '-qam', 'two');
    check('a commit of what was seen', await shell('git commit -qam two'), false);

    put('web/e.mjs', '2\n');
    git('commit', '-qam', 'three');
    check('changed and committed in one command', await shell('sed -i … && git commit -qam three'), true);
    check('named in the query', await shell('codegraph impact web/e.mjs', 'no symbol web/e.mjs'), false);
    check('settles it', await stop(), false);

    put('web/made.ts', '1\n');
    check('a new file by the shell', await shell('cat > web/made.ts'), false);
    git('add', '.');
    git('commit', '-qm', 'four');
    await shell('git commit');
    check('what was made here needs no question later', await edit('web/made.ts'), false);

    git('checkout', '-q', '-b', 'other', 'HEAD~3');
    check('another branch is no edit', await shell('git checkout other'), false);

    await send({ hook_event_name: 'SessionStart', source: 'compact' });
    check('after compaction it is asked again', await edit('a.go'), true);

    id = 's3';
    await commit('ls');
    put('web/b.tsx', '3\n');
    check('a session older than the hook, from its first command on', await shell('sed'), true);
    git('checkout', 'web/b.tsx');

    // Changes found at the start are somebody else's.
    id = 's2';
    put('web/d.ts', 'before\n');
    await send({ hook_event_name: 'SessionStart', source: 'startup' });
    check('a change from before the session', await shell('ls'), false);
    put('web/d.ts', 'after\n');
    check('and one on top of it', await shell('sed'), true);
    for (let i = 0; i < 3; i++) check('three times', typeof (await stop()) === 'string', true);
    check('then the person hears it', (await stop()).person, true);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  if (failed) process.exit(1);
  console.log(`graph-first self-test: ${count} cases pass`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--self-test')) await selfTest();
  else {
    const event = JSON.parse(readFileSync(0, 'utf8'));
    const root = process.env.CLAUDE_PROJECT_DIR ?? resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    const why = await answer(event, root);
    if (why?.person) console.log(JSON.stringify({ systemMessage: why.person }));
    else if (why) {
      // Exit 2 hands the reason to the agent: before a tool it also refuses it.
      process.stderr.write(`${why}\n`);
      process.exitCode = 2;
    }
  }
}
