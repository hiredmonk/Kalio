# Release Notes - LiveKit/Sarvam Demo Stabilization

Date: 2026-02-19
Environment: `https://kallio.clawflip.shop/demo`

## Summary
This release stabilizes the two-way Hinglish real-estate demo runtime for the `livekit_sarvam_bulbul_v3` flow by fixing configuration drift, worker startup/runtime incompatibilities, and DB fallback handling.

## Observed Production Issue
- Demo sessions reached `live` state but failed with `livekit.agent_unavailable`.
- Failure reason surfaced as `worker_not_joined`.
- Conversations could not start reliably.

## Root Causes
1. Sarvam model-speaker mismatch:
- `SARVAM_TTS_MODEL=bulbul:v3` with incompatible speaker (`anushka`) crashed worker jobs before stable join.

2. Deployment env drift:
- `rsync app/` copied local `.env.local` to VM and silently reverted runtime config.

3. STT streaming mismatch in worker:
- Non-streaming STT backend was used in a streaming path, causing runtime STT task errors.

4. Supabase schema-cache column error:
- Call record insert path did not robustly treat PostgREST schema-cache missing-column responses as a fallback case.

## Changes Implemented
### Runtime and Worker
- Added Sarvam model-speaker compatibility guardrails and explicit failure classification.
- Added STT/VAD streaming compatibility handling in LiveKit worker using StreamAdapter path for non-streaming STT backends.
- Improved LiveKit readiness/failure signaling and typed failure propagation to call stop/finalize reason fields.

### Server and Persistence
- Expanded DB missing-column detection to include schema-cache/code-based variants (`42703`, `PGRST204`, schema-cache text patterns).
- Preserved browser session creation path even when DB insert falls back to legacy columns.

### Deployment and Service Configuration
- Standard deploy sync now excludes env files:
  - `--exclude='.env.local' --exclude='.env.*'`
- Standardized systemd env path to:
  - `/home/ubuntu/Kallio/app/.env.local`

## Important Clarification About `.env.local`
Excluding `.env.local` in rsync does **not** discard the file.

It means:
- Local `.env.local` is not uploaded during code deploy.
- VM `.env.local` is preserved and not overwritten by local content.
- This is a permanent deployment safety fix (not a temporary hotfix).

## Validation Evidence
- VM services active after restart:
  - `kallio`
  - `kallio-livekit-worker`
- `POST /api/voice/session` returned `200` for `livekit_sarvam_bulbul_v3`.
- Worker logs showed:
  - worker registration
  - job reception
  - Sarvam websocket connection
- No fresh `worker_not_joined` or STT streaming crash signature in latest post-fix log window.

## Operational Guidance
- Keep runtime secrets only on VM in `app/.env.local`.
- Keep only templates/examples in git (`.env.local.example`).
- Continue using env-safe rsync for all future releases.

---

## Hotfix Addendum - LiveKit OpenAI Model Routing

Date: 2026-02-19
Environment: `https://kallio.clawflip.shop/demo`

### Observed Issue
- LiveKit calls connected and reached `assistant_responding`, but no usable assistant speech was produced.
- Worker logs showed repeated OpenAI 404 errors:
  - `This is not a chat model and thus not supported in the v1/chat/completions endpoint`

### Root Cause
- Worker LLM reasoning path used `OPENAI_REALTIME_MODEL` (default `gpt-realtime-mini`) in `openai.LLM(...)`.
- LiveKit OpenAI LLM plugin uses chat-completions style inference for reasoning; realtime-only models are not valid there.

### Fix Implemented
- Split model configuration by runtime purpose:
  - `OPENAI_REALTIME_MODEL` stays for browser OpenAI Realtime/WebRTC path.
  - `OPENAI_LLM_MODEL` (new, default `gpt-4o-mini`) is now used for LiveKit worker reasoning.
- Worker now emits warning `config_suspect_openai_llm_model` when `OPENAI_LLM_MODEL` appears to be a realtime model.
- Health/startup diagnostics include both configured model ids for easier drift detection.
- Added regression tests to enforce independent defaults/overrides for realtime vs worker LLM models.

### Deployment Follow-up Applied
- Updated VM worker code at:
  - `/home/ubuntu/Kallio/app/agent/livekit_worker.py`
- Ensured VM runtime env includes:
  - `OPENAI_REALTIME_MODEL=gpt-realtime-mini`
  - `OPENAI_LLM_MODEL=gpt-4o-mini`
- Restarted service:
  - `kallio-livekit-worker` active after restart at `2026-02-19 09:00:17 UTC`

---

## Hotfix Addendum - LiveKit Listening/Transcript Recovery

Date: 2026-02-19
Environment: `https://kallio.clawflip.shop/demo`

### Observed Issue
- Assistant greeting audio played, turn moved to `awaiting_user_speech`, but user turns did not advance.
- Browser debug traces lacked `conversation.item.input_audio_transcription.completed` events after greeting.

### Fix Implemented
- Worker now connects with `auto_subscribe=audio_only` to enforce inbound audio subscription for agent jobs.
- Worker emits richer diagnostics for session/input path:
  - `livekit.room.connected`
  - `livekit.participant.connected` / `livekit.participant.disconnected`
  - `livekit.track.subscribed`
  - `livekit.stt.pipeline.ready`
  - `livekit.stt.transcript.partial` / `livekit.stt.transcript.final`
- Browser now logs `user.state_changed` transitions with `old_state`/`new_state`.
- Browser adds a worker transcript watchdog (`12000ms`) in worker-turn mode:
  - if no worker transcript final event appears while waiting for user speech, browser enables local STT fallback and logs `livekit.local_stt_fallback_enabled`.
  - if worker transcript resumes, fallback is stopped and logged with `livekit.local_stt_fallback_recovered`.

### Validation Targets
- After greeting, at least one worker transcript event family appears for user speech.
- If worker transcript is delayed/missing, local fallback engages and the user can still continue conversation.

### Deployment Verification (VM)
- Code synced to VM with env-safe deploy:
  - `rsync -az --exclude='.env.local' --exclude='.env.*' app/ ubuntu@141.148.218.107:/home/ubuntu/Kallio/app/`
- Services restarted and verified active:
  - `kallio=active`
  - `kallio-livekit-worker=active`
- Worker deployment markers verified on VM:
  - `AutoSubscribe.AUDIO_ONLY`
  - `livekit.room.connected`
  - `livekit.stt.pipeline.ready`
  - `livekit.stt.transcript.final`
- VM health check passed:
  - `GET http://127.0.0.1:3002/health` returned `status=ok` at `2026-02-19T09:55:35.965Z`
- Session creation and dispatch validated in service logs:
  - `POST /api/voice/session` processed at `2026-02-19 09:56:01 UTC`
  - call id `1a068c72-044e-46d1-a5c5-afd325ac8491`
  - dispatch id `AD_uV37vwg3wnog`
  - worker job id `AJ_4P3den5qA2bT`
- LiveKit plugin smoke check on VM passed:
  - `python3 scripts/sarvam_livekit_smoke.py --check livekit-plugin --output json`
  - `overall_status: pass`

Note:
- During SSH-run `curl` invocations, an intermittent local process kill (`exit 137`) was observed for `POST /api/voice/session`. Backend and worker logs still confirm successful request handling and dispatch on the same validation window.

---

## Hotfix Addendum - LiveKit STT Root Cause Work (No Fallback Masking)

Date: 2026-02-19
Environment: `https://kallio.clawflip.shop/demo`

### Why this release
- Calls showed healthy mic publish + uplink, but worker STT events were missing during `awaiting_user_speech`.
- Browser local STT fallback masked the worker failure and delayed diagnosis.

### Changes implemented
1. STT provider control in runtime config
- Added:
  - `LIVEKIT_STT_PROVIDER` (`deepgram` or `openai`)
  - `DEEPGRAM_API_KEY`
  - `DEEPGRAM_STT_MODEL` (default `nova-3`)
  - `DEEPGRAM_STT_LANGUAGE` (default `multi`)
  - `LIVEKIT_DISABLE_BROWSER_LOCAL_STT_FALLBACK` (default `true`)

2. Worker STT pipeline hardening (`app/agent/livekit_worker.py`)
- Added provider-based STT initialization (Deepgram default, OpenAI optional).
- Added explicit provider failure classification:
  - `stt_provider_unavailable`
  - `deepgram_plugin_missing`
  - `deepgram_api_key_missing`
  - `openai_stt_init_failed:*`
- Worker now fails loudly on unavailable STT provider instead of silently degrading.
- Extended emitted diagnostics:
  - `stt_provider_requested`
  - `stt_provider_effective`
  - `stt_provider_issue`

3. Browser fallback behavior (`app/src/demo-page.js`)
- Added hard gate to block automatic local STT fallback when disabled.
- New warning event when blocked:
  - `livekit.local_stt_fallback_blocked`
- Added richer turn-control telemetry:
  - `disable_browser_local_stt_fallback`
  - `stt_provider`

4. Persistent runtime diagnostics (`app/src/db.js`, `app/src/server.js`, `app/sql/supabase_schema.sql`)
- Added `livekit_runtime_events` table and indexes.
- Browser now sends filtered runtime evidence with finalize payload.
- Server persists runtime events per call, with schema-not-ready fallback safety.

5. Documentation and tests
- Updated environment and dependency docs in `app/README.md` and `app/.env.local.example`.
- Extended regression coverage in `app/tests/demo-realtime-flow.test.js`.

### Deployment and verification
- Code synced to VM and both services restarted:
  - `kallio=active`
  - `kallio-livekit-worker=active`
- Verified deployed code markers on VM:
  - STT provider config and fallback disable flags
  - runtime-event persistence path
- Applied Supabase migration for `livekit_runtime_events`.
- Installed worker plugin dependency on VM:
  - `livekit-plugins-deepgram`
- Verified worker startup preload includes:
  - `livekit.plugins.deepgram`

### Runtime env note
- VM did not have `DEEPGRAM_API_KEY` set at deploy time.
- To avoid service interruption, VM was configured to:
  - `LIVEKIT_STT_PROVIDER=openai`
  - `LIVEKIT_DISABLE_BROWSER_LOCAL_STT_FALLBACK=true`
  - `OPENAI_STT_MODEL=gpt-4o-mini-transcribe`
  - `OPENAI_STT_LANGUAGE=en`
- This keeps fallback disabled and preserves root-cause visibility while Deepgram key onboarding is pending.

---

## Post-Deploy Verification Addendum - Worker Transcript Still Missing Pre-Fallback

Date: 2026-02-19
Environment: `https://kallio.clawflip.shop/demo`
Reference room: `kallio-demo-flat_outbound-224deba6`

### What was confirmed
- Browser mic track was live and published:
  - `livekit.mic_track.state_changed` (`ready_state=live`, `enabled=true`, `muted=false`)
  - `livekit.mic_track.published`
- Uplink transport was healthy during listening windows:
  - repeated `livekit.uplink.stats.sample` with continuously increasing `bytes_sent` and `packets_sent`
  - low RTT/jitter and no retransmit spikes

### What still failed
- During `awaiting_user_speech`, no worker transcript final events arrived.
- Watchdog warning fired first:
  - `worker_transcript_missing_during_listening`
- Then fallback path activated after timeout:
  - `livekit.local_stt_fallback_enabled` (reason: `worker_transcript_timeout`)
- User speech was then accepted via local fallback provider:
  - `provider: livekit_local_stt`

### Additional runtime signal observed
- Recoverable TTS provider network error was seen once:
  - `tts_error ... APIConnectionError('Connection error.', retryable=True)`
- This affected one response generation step but did not explain the upstream transcript-missing condition.

### Current conclusion
- The issue is not browser microphone capture or WebRTC uplink.
- The failing segment is worker-side transcript production/propagation before fallback engages.
- New telemetry now clearly isolates this boundary and confirms fallback is only masking the worker transcript gap.

---

## Hotfix Addendum - StreamAdapter + VAD Turn Detection Fix (Take 2)

Date: 2026-02-20
Environment: `https://kallio.clawflip.shop/demo`

### Symptom (unchanged from previous addendum)
- Agent greeting plays correctly (TTS works).
- Microphone audio IS being sent (uplink bytes increasing).
- VAD IS detecting user presence (`user.state_changed: listening -> away`).
- **Zero** `livekit.stt.transcript.partial` or `.final` events from the worker.
- Watchdog fires `worker_transcript_missing_during_listening` after 20s timeout.

### What was tried previously (Take 1) and why it was wrong

**Take 1 hypothesis:** "AgentSession auto-wraps non-streaming STT backends with StreamAdapter internally, so the manual `StreamAdapter` wrapping is redundant and possibly causing a double-VAD conflict."

**Take 1 fix:** Removed the `lk_stt.StreamAdapter(...)` wrapping and passed the raw non-streaming STT backend directly to `AgentSession(stt=...)`. Set `stt_stream_adapter_enabled: False` in all diagnostics. Updated info event to say "AgentSession will auto-wrap with VAD."

**Why Take 1 was wrong:** Per livekit-agents 1.4.x behavior, `AgentSession` does **not** auto-wrap non-streaming STT backends with `StreamAdapter`. Without `StreamAdapter`, the non-streaming backend (e.g., OpenAI `gpt-4o-mini-transcribe`) never receives VAD-gated audio chunks and never produces transcripts. The framework only auto-wraps in `FallbackAdapter` scenarios, not in the standard `AgentSession` path.

**Evidence:** After deploying Take 1, the exact same telemetry pattern persisted — zero transcript events, same watchdog firing, same failure mode. No change in behavior whatsoever.

### Root cause (revised, Take 2)

The original code before Take 1 **did correctly wrap** with `StreamAdapter`:
```python
stt_backend = lk_stt.StreamAdapter(stt=raw_stt_backend, vad=vad_backend)
```

But it then checked streaming support on the **wrapped** backend:
```python
stt_streaming_supported = _stt_supports_streaming(stt_backend)  # Returns True
turn_detection_mode = "stt" if stt_streaming_supported else "vad"  # Sets "stt"
```

`StreamAdapter` reports `capabilities.streaming = True` (it IS a streaming adapter). So `turn_detection_mode` was set to `"stt"`. But STT-mode turn detection expects **real-time phrase endpointing signals** (like Deepgram's streaming endpoint markers). `StreamAdapter` only emits a single `FINAL_TRANSCRIPT` after VAD detects silence — it does not emit the continuous endpointing cues that STT-mode turn detection needs to progress turns.

Result: turns never progressed because STT-mode was waiting for endpointing signals that never arrived.

### Fix (Take 2)

**Restore StreamAdapter wrapping, but force `turn_detection="vad"` for non-streaming STT backends.**

The key insight: check streaming support on the **raw** (unwrapped) backend, then wrap, then use that check for turn detection mode.

Changes in `app/agent/livekit_worker.py`:

1. **StreamAdapter wrapping restored:**
```python
raw_stt_backend = stt_backend
raw_stt_streaming_supported = _stt_supports_streaming(raw_stt_backend)
vad_backend = silero.VAD.load()
if raw_stt_backend is not None and not raw_stt_streaming_supported:
    stt_backend = lk_stt.StreamAdapter(stt=raw_stt_backend, vad=vad_backend)
turn_detection_mode = "stt" if raw_stt_streaming_supported else "vad"
```

2. **Diagnostic events updated** to reflect actual state:
   - `stt_backend_effective` now shows the wrapped backend name (e.g., `StreamAdapter`)
   - `stt_streaming_supported` reflects the wrapped backend's capabilities
   - `stt_stream_adapter_enabled` is computed dynamically: `raw_stt_backend is not None and not raw_stt_streaming_supported`
   - Info event reason code changed to `stt_stream_adapter_enabled`

### Decision table for future reference

| STT provider | `_stt_supports_streaming()` | StreamAdapter? | Turn detection | Example |
|---|---|---|---|---|
| Deepgram nova-3 | `True` (native streaming) | No | `"stt"` | Real-time endpointing works |
| OpenAI gpt-4o-mini-transcribe | `False` (batch API) | Yes, with VAD | `"vad"` | VAD gates audio, adapter batches |
| Any future streaming STT | `True` | No | `"stt"` | Native streaming path |

### Key lesson for future debugging
- `StreamAdapter` makes a non-streaming STT **appear** streaming to the framework (`capabilities.streaming = True`), but it does NOT provide real-time endpointing. Always use `"vad"` turn detection with `StreamAdapter`.
- The "double VAD" concern (passing same VAD to both StreamAdapter and AgentSession) is a non-issue — LiveKit docs explicitly show this pattern.
- When diagnosing "no transcripts" issues, check both: (a) whether audio reaches the STT backend at all (StreamAdapter wrapping), AND (b) whether turn detection mode is compatible with the STT backend's actual capabilities.

### Deployment
- Code synced to VM:
  - `rsync -az --exclude='.env.local' --exclude='.env.*' app/ ubuntu@141.148.218.107:/home/ubuntu/Kallio/app/`
- `kallio-livekit-worker` restarted and verified active (livekit-agents 1.4.2)

### Verification targets
- `livekit.stt.transcript.final` events appear after user speech
- Turn progresses `awaiting_user_speech` -> `assistant_responding`
- No `worker_transcript_missing_during_listening` watchdog warning
- Worker logs show STT API calls being made
- `session.updated` event shows `stt_stream_adapter_enabled: true` and `turn_detection: vad`

---

## Hotfix Addendum — STT Pipeline Root Cause: Two Silent Bugs + Diagnostic Hardening

Date: 2026-02-20
Environment: `https://kallio.clawflip.shop/demo`

### Context

After the StreamAdapter + VAD turn detection fix (Take 2), worker diagnostics were extended with a
`_LoggingSTTWrapper` / `_LoggingStream` class pair to instrument push-boundary counters and emit
per-sample diagnostic events (`stt.audio_push.sample`, `stt.stream.created`, etc.).
While verifying this instrumentation with a synthetic voice test, two additional silent root-cause
bugs were discovered and fixed.

---

### Bug 1 — `_LoggingStream` missing async context manager (`__aenter__`/`__aexit__`)

#### Symptom
- `stt.stream.created` fired (stream was instantiated).
- `stt.audio_push.sample` showed `push_frames: 0` — audio never reached the STT backend.
- No `stt.stream.event.*` transcript events ever appeared.
- Worker logs showed a silent crash with `AttributeError: __aenter__`.

#### Root cause
The agents SDK (livekit-agents 1.4.x) uses the STT stream as an async context manager:

```python
async with stt.stream(conn_options=conn_options) as stream:
    async for frame in audio:
        stream.push_frame(frame)
```

`_LoggingStream` was a thin wrapper around the inner `SpeechStream` but did not implement
`__aenter__` / `__aexit__`. When the SDK tried `async with logging_stream as stream:`,
it raised `AttributeError: __aenter__`. This was caught silently by the SDK's `@log_exceptions`
decorator on `_stt_task`, so no crash was visible in normal logs — the task simply exited quietly
and `push_frame` was never called for any turn.

#### Why it was hard to spot
The `@log_exceptions` decorator caught the exception and logged it at WARNING level only. Without
`LIVEKIT_STT_TRACE_ENABLED=true` and the browser event log open, the failure was invisible.
Every single speech turn crashed the STT task at entry, producing zero transcripts.

#### Fix
Added `__aenter__` and `__aexit__` to `_LoggingStream` that proxy to the inner stream's
corresponding methods, with safe fallback to `aclose()` if the inner stream lacks `__aexit__`:

```python
async def __aenter__(self):
    enter_fn = getattr(self._inner, "__aenter__", None)
    if callable(enter_fn):
        await enter_fn()
    return self

async def __aexit__(self, *args):
    exit_fn = getattr(self._inner, "__aexit__", None)
    if callable(exit_fn):
        await exit_fn(*args)
    else:
        await self.aclose()
```

**Lesson:** Any wrapper class that wraps an async context manager MUST implement `__aenter__` and
`__aexit__`. The SDK will silently discard streams that don't, and the failure is invisible without
trace-level instrumentation.

---

### Bug 2 — Browser publishing mic track with `source=UNKNOWN` (source=0)

#### Symptom
- Synthetic voice test: `publication_source=2 (microphone)` — STT pipeline worked.
- Real browser calls: `publication_source=0 (unknown)` — STT pipeline silently skipped all audio.
- Worker log: `source_is_microphone=False` on `livekit.track.subscribed` event.
- No `stt.audio_push.sample` with `push_frames > 0` for any browser call.

#### Root cause
`demo-page.js` published the microphone track with no `TrackPublishOptions`:

```javascript
await room.localParticipant.publishTrack(localAudioTrack);
```

`localAudioTrack` is a raw `MediaStreamTrack` obtained from `getUserMedia`. The LiveKit JS SDK
cannot auto-infer the source type from a raw `MediaStreamTrack` and defaults to `source=0
(UNKNOWN)`. The agents SDK's `_input.py` strictly gates audio routing to STT with this check:

```python
if publication.source not in self._accepted_sources:  # accepted = SOURCE_MICROPHONE only
    return
```

Tracks with `source=0` are silently dropped before they ever reach the STT pipeline. No error,
no warning — the audio just disappears.

#### Fix
Pass explicit `TrackPublishOptions` with the microphone source:

```javascript
const Track = livekitModule.Track;
await room.localParticipant.publishTrack(localAudioTrack, {
    source: Track?.Source?.Microphone ?? 'microphone',
});
```

**Lesson:** When using `publishTrack` with a raw `MediaStreamTrack` in the LiveKit JS SDK, always
pass `{ source: Track.Source.Microphone }`. Without it, the SDK defaults to `source=0` and the
agents SDK will silently discard all audio from that track.

---

### Why synthetic tests passed but live browser calls failed

This is the critical insight for future debugging: **the synthetic test was inadvertently
"cheating"** in a way that made it pass even when the browser path was broken.

The synthetic test script (`app/scripts/synthetic_voice_test.py`) uses the Python `livekit.rtc`
library and explicitly sets the track source when publishing:

```python
pub_opts = rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_MICROPHONE)
await room.local_participant.publish_track(track, pub_opts)
```

The Python RTC library requires the source to be passed explicitly — there is no auto-inference.
So the synthetic track always had `publication_source=2 (microphone)`, which passed the SDK gate.

The browser code (`demo-page.js`) used the JS SDK with a raw `MediaStreamTrack` and no options,
getting `publication_source=0 (unknown)`, which the SDK gate rejected.

**Consequence:** A green synthetic test only proves the worker STT pipeline works when it receives
a `SOURCE_MICROPHONE` track. It does NOT prove the browser is sending one. After Bug 1 was fixed
(the `__aenter__` crash), the synthetic test went green immediately, but the browser was still
broken by Bug 2. The two bugs had different blast radii:

| Bug | Synthetic test | Browser calls |
|-----|---------------|---------------|
| Bug 1: `__aenter__` missing | Broken (all turns crash) | Broken (all turns crash) |
| Bug 2: `source=0` from browser | Not affected (Python sets source explicitly) | Broken (SDK gate rejects audio) |

After fixing Bug 1, synthetic passed. After fixing Bug 2, browser also passed. Both bugs were
required to fix before end-to-end browser calls worked.

**Future guideline:** After any STT pipeline change, always verify with a real browser microphone
call, not just the synthetic test. Check worker logs for `publication_source_label=microphone`
(not `unknown`) on the `livekit.track.subscribed` event.

---

### _LoggingSTTWrapper hardening (architect review fixes, applied same session)

As part of the same diagnostic work, four robustness improvements were applied to the
`_LoggingSTTWrapper` class in `app/agent/livekit_worker.py`:

1. **`time.monotonic()` instead of `asyncio.get_event_loop().time()`** in `push_frame()` sampling.
   `asyncio.get_event_loop().time()` is unsafe in sync context (may create a new event loop or
   behave oddly). `time.monotonic()` is loop-independent and always correct.

2. **Robust `memoryview`-safe frame data extraction** in `push_frame()`:
   LiveKit RTC frames may expose `.data` as a `memoryview` (not plain `bytes`). The previous
   `bytes(getattr(frame, "data", b""))` would raise `TypeError` on `memoryview`. Also handles
   alternate attribute name `.buffer` and any conversion failure without crashing `push_frame`.

3. **Async-safety guard in `stream()`**: Added `inspect.isawaitable()` check on the return value
   of `self._inner.stream()`. If a future backend returns a coroutine instead of a stream object,
   the guard closes it (suppresses `never awaited` warning), emits a `stt.stream.backend_async_error`
   diagnostic event, and wraps `None` — producing a clear `TypeError` in logs rather than silent
   corruption. For current backends (Sarvam STT, native streaming) this is a no-op.

4. **`import time` added** at module top level (required for fix 1).

---

### Sarvam STT — native streaming, no StreamAdapter needed

The STT provider in the current deployment is `sarvam` (`saaras:v3`), which supports native
streaming (`capabilities.streaming = True`). This means:
- No `StreamAdapter` wrapping is applied (`stt_stream_adapter_enabled: false`).
- Turn detection mode is `"stt"` (real-time endpointing from the Sarvam STT WS stream).
- The StreamAdapter + VAD turn detection path (from the previous hotfix) is only active for
  non-streaming backends (e.g., OpenAI `gpt-4o-mini-transcribe`).

The decision table from the previous addendum still applies:

| STT provider | Native streaming | StreamAdapter? | Turn detection |
|---|---|---|---|
| Sarvam saaras:v3 | Yes | No | `"stt"` |
| Deepgram nova-3 | Yes | No | `"stt"` |
| OpenAI gpt-4o-mini-transcribe | No | Yes, with VAD | `"vad"` |

---

### Diagnostic infrastructure added

`LIVEKIT_STT_TRACE_ENABLED=true` env var activates the full push-boundary event stream, visible
in the browser event log panel and persisted to `livekit_runtime_events`. Key events:

| Event | Meaning |
|---|---|
| `stt.stream.created` | STT stream instantiated for a new turn |
| `stt.audio_push.sample` | Sampled `push_frames` count — zero means audio never reached STT |
| `stt.stream.event.*` | Forwarded `SpeechEvent` from the backend (transcripts, VAD events) |
| `stt.stream.backend_async_error` | Backend returned a coroutine instead of a stream (should not appear) |
| `livekit.track.subscribed` | Track gate check — `source_is_microphone` must be `true` |
| `livekit.audio_ingress.sample` | Raw ingress frame count — nonzero confirms audio arrives at the worker |

**Diagnostic checklist for "no transcripts" bugs:**

1. `livekit.track.subscribed` present with `source_is_microphone=true`? If no → browser
   `publishTrack` is not setting `Track.Source.Microphone`.
2. `livekit.audio_ingress.sample` with nonzero `frames_total`? If no → WebRTC uplink problem.
3. `stt.stream.created` firing? If no → `_stt_task` crashing before stream creation (check for
   `__aenter__` errors or wrapper instantiation failures).
4. `stt.audio_push.sample` with `push_frames > 0`? If no → audio not reaching STT backend.
   Check `stt.stream.backend_async_error` and `__aenter__`/`__aexit__` implementation.
5. `stt.stream.event.speecheventtype.final_transcript` firing? If no → STT API problem or audio
   format mismatch.
6. `conversation.item.input_audio_transcription.completed` firing? If no → transcript not being
   forwarded to the session/LLM.

---

### Synthetic voice test (`app/scripts/synthetic_voice_test.py`)

A new end-to-end test script was added. It:
- Calls the Kallio API to get a real LiveKit session token.
- Joins the LiveKit room using `livekit.rtc` (Python), publishing `SOURCE_MICROPHONE` audio.
- Fetches real Hinglish speech audio from Sarvam TTS (Hindi text) and resamples to 16kHz mono.
- Streams audio frames to trigger Silero VAD (pure sine tones do NOT trigger VAD — real speech is required).
- Captures all data-channel events and reports pass/fail for 6 diagnostic checks.

**Important caveat:** This test sets `SOURCE_MICROPHONE` explicitly via Python RTC. It does not
exercise the browser JS SDK track publishing path and therefore cannot catch `source=0` bugs in
`demo-page.js`. It is a worker-pipeline test, not a full browser integration test.

---

### Deployment

Files changed:
- `app/agent/livekit_worker.py` — `_LoggingStream __aenter__`/`__aexit__`, hardening fixes
- `app/src/demo-page.js` — `publishTrack` with `Track.Source.Microphone`
- `app/scripts/synthetic_voice_test.py` — new synthetic test script

Deployed via:
```bash
rsync -az --exclude='.env.local' --exclude='.env.*' app/ ubuntu@141.148.218.107:/home/ubuntu/Kallio/app/
sudo systemctl restart kallio kallio-livekit-worker
```

### Verification (synthetic test)
```
[test] SUMMARY — 237 events received
  ✓  livekit.track.subscribed (source_is_microphone=true)
  ✓  stt.stream.created
  ✓  stt.audio_push.sample (push_frames>0)
  ✓  stt.stream.event.* (transcript)
  ✓ (no error)  stt.stream.backend_async_error (SHOULD NOT appear)
  ✓  agent.turn.start or agent.greeting
```

Multiple full turns completed (Hindi/Hinglish transcripts confirmed): `नमस्ते,` → `आप कालियो के flat desk पर connected हैं?` → `मैं सुमित हूं।`
