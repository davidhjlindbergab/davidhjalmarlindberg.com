/* Andrum's three recordings share a timeline and a gain. Only the selected recording is audible.
   const player = new AndrumPlayer({ onChange: render });
   Call play() or toggle() directly from a gesture. Poll time() in the visualizer's frame loop.
   For a self-contained page, supply audio: { untouched, ducked, andrum } as base64 or data URLs. */
(() => {
  "use strict";

  const files = {
    untouched: "listen-untouched.mp3",
    ducked: "listen-turned-down.mp3",
    andrum: "listen-andrum.mp3"
  };
  const ways = Object.keys(files);
  const fade = 0.024;

  function unpack(value) {
    const raw = atob(value.replace(/^data:[^,]*;base64,/i, ""));
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes.buffer;
  }

  // Anchor the new ramp at the exact gain reached by the old one, including rapid switches.
  function ramp(param, now, from, to) {
    param.cancelScheduledValues(now);
    param.setValueAtTime(from, now);
    param.linearRampToValueAtTime(to, now + fade);
  }

  function within(promise, ms, message) {
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    });
    return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
  }

  class AndrumPlayer {
    constructor(options = {}) {
      const demo = options.data || window.ANDRUM_DEMO || {};
      this.duration = demo.loop || 37.4;
      this.lead = demo.lead ?? 0.5;
      this.way = ways.includes(options.way) ? options.way : "andrum";
      this.base = (options.base ?? "assets/audio/").replace(/([^/])$/, "$1/");
      this.audio = options.audio || window.ANDRUM_AUDIO || {};
      this.onChange = options.onChange || (() => {});
      this.position = 0;
      this.phrase = 0;
      this.loading = false;
      this.error = null;
      this.request = 0;
      this.session = null;
      this.context = null;
      this.buffers = null;
      this.pending = null;
      this.onVisibility = () => { if (document.hidden) this.pause(); };
      this.onLeave = () => this.pause();
      document.addEventListener("visibilitychange", this.onVisibility);
      window.addEventListener("pagehide", this.onLeave);
    }

    get playing() { return this.session !== null; }

    get state() {
      const time = this.time(); // Updates the audible passage, even between animation frames.
      return {
        way: this.passage, comparing: !!this.phrase, playing: this.playing,
        loading: this.loading, error: this.error, time, duration: this.duration
      };
    }

    // Sample the output clock so the graphic follows the sound reaching the listener.
    time() {
      const s = this.session;
      if (!s) return this.position;
      const ctx = this.context;
      const stamp = ctx.getOutputTimestamp?.();
      const now = ctx.currentTime;
      const audible = stamp && stamp.performanceTime > 0 && ctx.state === "running"
        ? Math.min(now, stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000)
        : now - (ctx.outputLatency || ctx.baseLatency || 0);
      s.elapsed = Math.max(s.elapsed, audible - s.start);
      if(s.phrase)return s.offset + (s.elapsed % s.phrase);
      return (s.offset + s.elapsed) % this.duration;
    }

    _cancelLoad() {
      this.controller?.abort();
      this.controller = null;
      this.pending = null;
    }

    select(demo, audio, base) {
      // Keep the output clock and crossfade ramps. Retire the old loads before
      // asking for a different arrangement, even on a slow mobile connection.
      ++this.request;
      this._stop();
      this._cancelLoad();
      this.buffers = null;
      this.loading = false;
      this.error = null;
      this.position = 0;
      this.phrase = 0;
      this.duration = demo.loop;
      this.lead = demo.lead;
      this.base = base;
      this.audio = audio || {};
    }

    async _read(way) {
      const encoded = this.audio[way] || this.audio[files[way]];
      if (encoded) return unpack(encoded);
      const response = await fetch(this.base + files[way] + "?v=1122", {signal:this.controller.signal});
      if (!response.ok) throw new Error("Missing audio for " + way);
      return response.arrayBuffer();
    }

    // A canceled decode can finish after a retry. Only the current request owns the buffers.
    _load(ctx) {
      if (this.buffers) return Promise.resolve(this.buffers);
      if (!this.pending) {
        const owner = this.controller = new AbortController();
        const length = this.lead + this.duration;
        const decode = async way => {
          const bytes = await this._read(way);
          if (owner.signal.aborted) throw new Error("Audio load canceled");
          const buffer = await new Promise((resolve, reject) => {
            const result = ctx.decodeAudioData(bytes, resolve, reject);
            if (result) result.then(resolve, reject);
          });
          if (buffer.duration + 0.0001 < length) throw new Error("Incomplete audio for " + way);
          return buffer;
        };
        this.pending = within(Promise.all(ways.map(decode)), 30000, "Audio load timed out")
          .then(buffers => {
            if (!this.disposed && owner === this.controller) this.buffers = buffers;
            return buffers;
          })
          .catch(error => {
            owner.abort(); // Stop sibling downloads after a timeout or missing file.
            throw error;
          })
          .finally(() => {
            if (owner === this.controller) {
              this.pending = null;
              this.controller = null;
            }
          });
      }
      return this.pending;
    }

    compare(offset, seconds) {
      if (this.playing) this.pause();
      this.position = offset;
      this.way = 'untouched';
      this.phrase = seconds;
      if (this.loading) {
        // The in-flight play request will start at this cue with the same recordings.
        this.onChange(this.state);
        return;
      }
      return this.play();
    }

    // AudioContext schedules all three identical excerpts. The screen only follows
    // the output clock, so a slow frame can't change the audio edit points.
    get passage() {
      const group = this.session;
      if (!group?.phrase) return this.way;
      return ways[Math.min(2, Math.floor(group.elapsed / group.phrase))];
    }

    _start(delay = 0.03) {
      const ctx = this.context;
      const master = ctx.createGain();
      const start = ctx.currentTime + delay;
      const group = { start, phrase: this.phrase, offset: this.position, elapsed: 0, switched: start, master, tracks: [] };
      master.gain.setValueAtTime(0, start);
      master.gain.linearRampToValueAtTime(1, start + fade);
      master.connect(ctx.destination);
      try {
        ways.forEach((way, i) => {
          const source = ctx.createBufferSource();
          const gain = ctx.createGain();
          const level = this.way === way ? 1 : 0;
          group.tracks.push({ source, gain, from: level, to: level });
          source.buffer = this.buffers[i];
          source.connect(gain);
          gain.connect(master);
          if (group.phrase) {
            const at = start + i * group.phrase;
            const end = at + group.phrase;
            const last = i === ways.length - 1;
            gain.gain.setValueAtTime(i ? 0 : 1, at);
            gain.gain.linearRampToValueAtTime(1, at + fade);
            gain.gain.setValueAtTime(1, end - (last ? fade : 0));
            gain.gain.linearRampToValueAtTime(0, end + (last ? 0 : fade));
            source.onended = () => {
              source.disconnect();
              gain.disconnect();
              if (last && this.session === group) {
                this.session = null;
                this.position = group.offset;
                this.way = 'andrum';
                this.phrase = 0;
                master.disconnect();
                this._rest();
                this.onChange(this.state);
              }
            };
            source.start(at, this.lead + group.offset, group.phrase + (last ? 0 : fade));
            return;
          }
          source.loop = true;
          source.loopStart = this.lead;
          source.loopEnd = this.lead + this.duration;
          gain.gain.value = level;
          source.start(start, this.lead + group.offset);
        });
        this.session = group;
      } catch (error) {
        master.disconnect();
        for (const { source } of group.tracks) {
          try { source.stop(); } catch (_) { /* A source may not have started. */ }
          source.disconnect();
        }
        throw error;
      }
    }

    _stop() {
      const group = this.session;
      if (!group) return;
      this.session = null;
      const now = this.context.currentTime;
      if (now >= group.start) ramp(group.master.gain, now, Math.min(1, (now - group.start) / fade), 0);
      for (const { source, gain } of group.tracks) {
        source.onended = () => {
          source.disconnect();
          gain.disconnect();
        };
        source.stop(now < group.start ? now : now + fade);
      }
    }

    async play() {
      if (this.playing) return true;
      if (this.loading || this.disposed || document.hidden) return false;
      const request = ++this.request;
      clearTimeout(this.suspendTimer);
      this.error = null;
      this.loading = true;
      this.onChange(this.state);
      const Audio = window.AudioContext || window.webkitAudioContext;
      try {
        if (!Audio) throw new Error("Web Audio unavailable");
        if (!this.context || this.context.state === "closed") {
          try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (_) {}
          const ctx = this.context = new Audio();
          ctx.onstatechange = () => {
            if (this.context === ctx && this.playing && ctx.state !== "running") this.pause();
          };
        }
        const ctx = this.context;
        // Resume before the first await to keep the gesture valid on phones.
        const running = ctx.resume();
        await Promise.all([within(running, 6000, "Audio blocked"), this._load(ctx)]);
        if (request !== this.request) return false;
        if (document.hidden) { this.pause(); return false; }
        if (ctx.state !== "running") throw new Error("Audio paused by device");
        this._start();
      } catch (error) {
        if (request !== this.request) return false;
        this._cancelLoad();
        this.phrase = 0;
        this.error = !Audio ? "This browser doesn’t support Web Audio."
          : "The demo couldn’t start. Press Play to retry.";
        this._rest();
      }
      this.loading = false;
      this.onChange(this.state);
      return this.playing;
    }

    _rest() {
      clearTimeout(this.suspendTimer);
      this.suspendTimer = setTimeout(() => {
        if (!this.loading && !this.playing && this.context?.state === "running") {
          this.context.suspend().catch(() => {});
        }
      }, 100);
    }

    pause() {
      if (!this.playing && !this.loading) return;
      ++this.request;
      this.position = this.time();
      this.way = this.passage;
      this.phrase = 0;
      if (this.loading) this._cancelLoad();
      this.loading = false;
      this._stop();
      this._rest();
      this.onChange(this.state);
    }

    toggle() {
      if (this.loading || this.playing) {
        this.pause();
        return Promise.resolve(false);
      }
      return this.play();
    }

    setWay(way) {
      if (!ways.includes(way)) return;
      if (this.phrase) {
        this.seek(this.time(), way);
        return;
      }
      if (this.way === way) return;
      this.way = way;
      const group = this.session;
      if (group) {
        const now = this.context.currentTime;
        // A shared linear fade keeps the common vocal at unity, even between rapid presses.
        const fraction = Math.max(0, Math.min(1, (now - group.switched) / fade));
        group.tracks.forEach((track, i) => {
          track.from += (track.to - track.from) * fraction;
          track.to = ways[i] === way ? 1 : 0;
          ramp(track.gain.gain, now, track.from, track.to);
        });
        group.switched = now;
      }
      this.onChange(this.state);
    }

    seek(seconds, way = this.passage) {
      if (!Number.isFinite(seconds)) return;
      this.way = way;
      this.phrase = 0;
      this.position = Math.max(0, seconds) % this.duration;
      if (this.playing) {
        this._stop();
        // Fade in under the retiring group rather than inserting a gap on each seek.
        this._start(0.003);
      }
      this.onChange(this.state);
    }

    destroy() {
      this.controller?.abort();
      this.disposed = true;
      this.pause();
      clearTimeout(this.suspendTimer);
      document.removeEventListener("visibilitychange", this.onVisibility);
      window.removeEventListener("pagehide", this.onLeave);
      if (this.context) {
        this.context.onstatechange = null;
        this.context.close().catch(() => {});
        this.context = null;
      }
      this.buffers = null;
    }
  }

  window.AndrumPlayer = AndrumPlayer;
})();
