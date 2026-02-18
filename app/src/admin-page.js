export function renderAdminPage() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Kallio Admin</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f6f8fb;
      --panel: #ffffff;
      --line: #dbe2ea;
      --text: #10233b;
      --muted: #56708f;
      --accent: #0d6efd;
      --good: #118a4a;
    }
    body {
      margin: 0;
      font-family: ui-sans-serif, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
    }
    .wrap {
      max-width: 1100px;
      margin: 0 auto;
      padding: 20px;
    }
    h1, h2 {
      margin: 0 0 12px;
    }
    .grid {
      display: grid;
      gap: 16px;
      grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
    }
    .card {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 12px;
      padding: 14px;
    }
    label {
      display: block;
      margin: 10px 0 6px;
      font-weight: 600;
    }
    input, select, textarea {
      width: 100%;
      box-sizing: border-box;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 10px;
      font: inherit;
    }
    textarea {
      min-height: 100px;
      resize: vertical;
    }
    button {
      margin-top: 12px;
      padding: 10px 14px;
      border: 0;
      border-radius: 8px;
      background: var(--accent);
      color: white;
      cursor: pointer;
      font: inherit;
      font-weight: 600;
    }
    .meta {
      font-size: 13px;
      color: var(--muted);
      margin-bottom: 12px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
    }
    th, td {
      border-bottom: 1px solid var(--line);
      padding: 8px;
      text-align: left;
      vertical-align: top;
    }
    .ok {
      color: var(--good);
      font-weight: 600;
    }
    .muted {
      color: var(--muted);
    }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Kallio MVP Admin</h1>
    <p class="meta">Callback-only mode • Recording disabled • Public admin currently enabled</p>

    <div class="grid">
      <section class="card">
        <h2>Agent Config</h2>
        <form id="config-form">
          <label for="business_name">Business Name</label>
          <input id="business_name" name="business_name" required />

          <label for="agent_name">Agent Name</label>
          <input id="agent_name" name="agent_name" required />

          <label for="language_mode">Language</label>
          <select id="language_mode" name="language_mode">
            <option value="en">English</option>
            <option value="hinglish">Hinglish</option>
          </select>

          <label for="escalation_number">Escalation Number</label>
          <input id="escalation_number" name="escalation_number" />

          <label for="business_hours_ist">Business Hours (IST)</label>
          <input id="business_hours_ist" name="business_hours_ist" />

          <label for="instructions">Extra Instructions</label>
          <textarea id="instructions" name="instructions"></textarea>

          <button type="submit">Save Config</button>
          <p id="config-status" class="meta"></p>
        </form>
      </section>

      <section class="card">
        <h2>Recent Calls</h2>
        <p class="meta">Latest 50 calls</p>
        <div id="calls-wrap" class="muted">Loading...</div>
      </section>
    </div>
  </div>

  <script>
    async function fetchConfig() {
      const res = await fetch('/admin/config');
      if (!res.ok) throw new Error('Unable to fetch config');
      return res.json();
    }

    async function fetchCalls() {
      const res = await fetch('/admin/calls?limit=50');
      if (!res.ok) throw new Error('Unable to fetch calls');
      return res.json();
    }

    function fillConfig(cfg) {
      for (const [key, value] of Object.entries(cfg)) {
        const el = document.querySelector('[name="' + key + '"]');
        if (el && value !== null && value !== undefined) {
          el.value = value;
        }
      }
    }

    function renderCalls(rows) {
      if (!rows.length) {
        return '<p class="muted">No calls yet.</p>';
      }

      const head = '<table><thead><tr><th>Call ID</th><th>From</th><th>Status</th><th>Outcome</th><th>Summary</th><th>Started</th></tr></thead><tbody>';
      const body = rows.map((row) => {
        const started = row.started_at ? new Date(row.started_at).toLocaleString() : '-';
        return '<tr>' +
          '<td>' + (row.exotel_call_id || row.id || '-') + '</td>' +
          '<td>' + (row.from_number || '-') + '</td>' +
          '<td>' + (row.status || '-') + '</td>' +
          '<td>' + (row.outcome || '-') + '</td>' +
          '<td>' + (row.summary || '-') + '</td>' +
          '<td>' + started + '</td>' +
          '</tr>';
      }).join('');
      const tail = '</tbody></table>';
      return head + body + tail;
    }

    async function init() {
      try {
        const cfg = await fetchConfig();
        fillConfig(cfg);
        document.getElementById('config-status').textContent = 'Config loaded';
        document.getElementById('config-status').className = 'ok';
      } catch (err) {
        document.getElementById('config-status').textContent = err.message;
      }

      try {
        const calls = await fetchCalls();
        document.getElementById('calls-wrap').innerHTML = renderCalls(calls);
      } catch (err) {
        document.getElementById('calls-wrap').textContent = err.message;
      }
    }

    document.getElementById('config-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const status = document.getElementById('config-status');
      status.textContent = 'Saving...';
      status.className = 'meta';
      const body = Object.fromEntries(new FormData(event.target).entries());

      try {
        const res = await fetch('/admin/config', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body)
        });

        if (!res.ok) {
          const text = await res.text();
          throw new Error(text || 'Save failed');
        }

        status.textContent = 'Saved';
        status.className = 'ok';
      } catch (err) {
        status.textContent = err.message;
        status.className = 'meta';
      }
    });

    init();
  </script>
</body>
</html>`;
}
