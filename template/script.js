/**
 * @file script.js
 * Procrastination Punisher — Countdown Timer
 *
 * Architecture follows SOLID principles:
 *  S - Single Responsibility : each class owns exactly one concern
 *  O - Open / Closed         : behaviour is extended without modifying existing classes
 *  L - Liskov Substitution   : concrete components are interchangeable through shared interfaces
 *  I - Interface Segregation : each class exposes a small, focused API
 *  D - Dependency Inversion  : UIController depends on abstractions injected at bootstrap
 */

'use strict';

// ════════════════════════════════════════════════════════════
// Logger — centralised, styled console output
// ════════════════════════════════════════════════════════════
const Logger = Object.freeze({
  info:  (...a) => console.log  ('%c[INFO]',  'color:#00e5ff;font-weight:bold;', ...a),
  warn:  (...a) => console.warn ('%c[WARN]',  'color:#facc15;font-weight:bold;', ...a),
  error: (...a) => console.error('%c[ERROR]', 'color:#f87171;font-weight:bold;', ...a),
  debug: (...a) => console.debug('%c[DEBUG]', 'color:#a78bfa;font-weight:bold;', ...a),
});

// ════════════════════════════════════════════════════════════
// TimerValidator (S) — validates raw user input
// Knows nothing about the DOM or timing.
// ════════════════════════════════════════════════════════════
class TimerValidator {
  static MIN_SECONDS = 3;
  static MAX_SECONDS = 3_600; // 1 hour

  /**
   * Validates hours, minutes, and seconds.
   * @param {number} h - hours
   * @param {number} m - minutes
   * @param {number} s - seconds
   * @returns {{ valid: boolean, message?: string }}
   */
  validate(h, m, s) {
    try {
      // Guard: values must be finite non-negative numbers
      if ([h, m, s].some(v => !Number.isFinite(v) || v < 0)) {
        return {
          valid: false,
          message: '⚠️ Please enter valid non-negative numbers in all fields.',
        };
      }

      if (h > 1) {
        return {
          valid: false,
          message: '⚠️ Hours cannot exceed 1 (max allowed time is 1 hour).',
        };
      }
      if (m > 59) {
        return { valid: false, message: '⚠️ Minutes must be between 0 and 59.' };
      }
      if (s > 59) {
        return { valid: false, message: '⚠️ Seconds must be between 0 and 59.' };
      }

      const total = h * 3_600 + m * 60 + s;

      if (total < TimerValidator.MIN_SECONDS) {
        return {
          valid: false,
          message: `⚠️ Minimum time is ${TimerValidator.MIN_SECONDS} seconds. Give procrastination at least a fighting chance!`,
        };
      }
      if (total > TimerValidator.MAX_SECONDS) {
        return {
          valid: false,
          message: '⚠️ Maximum time is 1 hour (01:00:00). Even procrastinators have limits.',
        };
      }

      Logger.info('TimerValidator: input valid', { h, m, s, totalSeconds: total });
      return { valid: true };
    } catch (err) {
      Logger.error('TimerValidator.validate — unexpected error', err);
      return { valid: false, message: '⚠️ Unexpected validation error. Please try again.' };
    }
  }
}

// ════════════════════════════════════════════════════════════
// TimerDisplay (S) — updates the HH:MM:SS and ms DOM elements.
// Owns rendering only; knows nothing about timing logic.
// ════════════════════════════════════════════════════════════
class TimerDisplay {
  #timeEl;
  #msEl;

  /**
   * @param {HTMLElement} timeEl - element showing HH:MM:SS
   * @param {HTMLElement} msEl  - element showing milliseconds
   */
  constructor(timeEl, msEl) {
    this.#timeEl = timeEl;
    this.#msEl   = msEl;
    Logger.debug('TimerDisplay: constructed');
  }

  /**
   * Renders remaining milliseconds onto the display.
   * @param {number} remainingMs
   */
  update(remainingMs) {
    try {
      const ms       = Math.floor(remainingMs % 1_000);
      const totalSec = Math.floor(remainingMs / 1_000);
      const s        = totalSec % 60;
      const m        = Math.floor(totalSec / 60) % 60;
      const h        = Math.floor(totalSec / 3_600);

      this.#timeEl.textContent = `${this.#pad2(h)}:${this.#pad2(m)}:${this.#pad2(s)}`;
      this.#msEl.textContent   = this.#pad3(ms);
    } catch (err) {
      Logger.error('TimerDisplay.update — render error', err);
    }
  }

  /** Sets the urgency (red flashing) style when time is nearly up. */
  setUrgent(urgent) {
    try {
      if (urgent) {
        this.#timeEl.classList.add('finishing');
      } else {
        this.#timeEl.classList.remove('finishing');
      }
    } catch (err) {
      Logger.error('TimerDisplay.setUrgent — error', err);
    }
  }

  /** Resets display to all-zero state. */
  reset() {
    try {
      this.#timeEl.textContent = '00:00:00';
      this.#msEl.textContent   = '000';
      this.setUrgent(false);
      Logger.debug('TimerDisplay: reset');
    } catch (err) {
      Logger.error('TimerDisplay.reset — error', err);
    }
  }

  // ── private helpers ──────────────────────────────────────
  #pad2(n) { return String(Math.floor(n)).padStart(2, '0'); }
  #pad3(n) { return String(Math.floor(n)).padStart(3, '0'); }
}

// ════════════════════════════════════════════════════════════
// AudioService (S) — generates alarm tones via Web Audio API.
// Owns sound generation only.
// ════════════════════════════════════════════════════════════
class AudioService {
  #ctx = null;

  /** Lazily creates / resumes the AudioContext. */
  #getContext() {
    try {
      if (!this.#ctx || this.#ctx.state === 'closed') {
        this.#ctx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (this.#ctx.state === 'suspended') {
        this.#ctx.resume().catch(e => Logger.error('AudioService: resume failed', e));
      }
      return this.#ctx;
    } catch (err) {
      Logger.error('AudioService.#getContext — error', err);
      return null;
    }
  }

  /**
   * Plays an ascending sequence of punchy beeps.
   * Uses square oscillators for a retro digital feel.
   */
  playAlarm() {
    try {
      const ctx = this.#getContext();
      if (!ctx) {
        Logger.warn('AudioService: no AudioContext, skipping alarm');
        return;
      }

      /** @type {{ t: number, f: number, d: number }[]} */
      const beeps = [
        { t: 0.00, f: 880,  d: 0.16 },
        { t: 0.22, f: 1100, d: 0.16 },
        { t: 0.44, f: 880,  d: 0.16 },
        { t: 0.66, f: 1100, d: 0.16 },
        { t: 0.88, f: 1320, d: 0.38 },
      ];

      beeps.forEach(({ t, f, d }) => {
        const osc  = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'square';
        osc.frequency.setValueAtTime(f, ctx.currentTime + t);
        gain.gain.setValueAtTime(0.32, ctx.currentTime + t);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + d);
        osc.start(ctx.currentTime + t);
        osc.stop(ctx.currentTime + t + d + 0.02);
      });

      Logger.info('AudioService: alarm played');
    } catch (err) {
      Logger.error('AudioService.playAlarm — error', err);
    }
  }
}

// ════════════════════════════════════════════════════════════
// AlarmController (S) — manages the visual alert banner.
// Owns banner visibility and auto-hide scheduling only.
// ════════════════════════════════════════════════════════════
class AlarmController {
  #alertEl;
  #hideTimer = null;
  static HIDE_DELAY_MS = 10_000;

  /** @param {HTMLElement} alertEl */
  constructor(alertEl) {
    this.#alertEl = alertEl;
    Logger.debug('AlarmController: constructed');
  }

  /** Shows the banner and schedules auto-hide after 10 s. */
  show() {
    try {
      this.#cancelTimer();
      this.#alertEl.classList.remove('hidden');
      Logger.info('AlarmController: banner shown');

      this.#hideTimer = setTimeout(() => {
        this.hide();
        Logger.info('AlarmController: banner auto-hidden after 10 s');
      }, AlarmController.HIDE_DELAY_MS);
    } catch (err) {
      Logger.error('AlarmController.show — error', err);
    }
  }

  /** Hides the banner immediately and cancels any pending auto-hide. */
  hide() {
    try {
      this.#alertEl.classList.add('hidden');
      this.#cancelTimer();
      Logger.debug('AlarmController: banner hidden');
    } catch (err) {
      Logger.error('AlarmController.hide — error', err);
    }
  }

  #cancelTimer() {
    if (this.#hideTimer !== null) {
      clearTimeout(this.#hideTimer);
      this.#hideTimer = null;
    }
  }
}

// ════════════════════════════════════════════════════════════
// WarningController (S) — manages the validation warning element.
// ════════════════════════════════════════════════════════════
class WarningController {
  #el;

  /** @param {HTMLElement} el */
  constructor(el) {
    this.#el = el;
    Logger.debug('WarningController: constructed');
  }

  /** @param {string} message */
  show(message) {
    try {
      this.#el.textContent = message;
      this.#el.classList.remove('hidden');
      Logger.warn('WarningController: warning shown —', message);
    } catch (err) {
      Logger.error('WarningController.show — error', err);
    }
  }

  hide() {
    try {
      this.#el.classList.add('hidden');
      this.#el.textContent = '';
      Logger.debug('WarningController: warning hidden');
    } catch (err) {
      Logger.error('WarningController.hide — error', err);
    }
  }
}

// ════════════════════════════════════════════════════════════
// TimerEngine (S) — owns the countdown timing loop.
// Knows nothing about the DOM. Calls injected callbacks on
// each tick and when the countdown ends.
// ════════════════════════════════════════════════════════════
class TimerEngine {
  #onTick;
  #onFinish;
  #intervalId = null;
  #startedAt  = null;
  #totalMs    = 0;
  static #TICK_MS = 16; // ~60 fps

  /**
   * @param {function(number): void} onTick   - called with remaining ms each tick
   * @param {function(): void}       onFinish - called when countdown reaches zero
   */
  constructor(onTick, onFinish) {
    this.#onTick   = onTick;
    this.#onFinish = onFinish;
    Logger.debug('TimerEngine: constructed');
  }

  /**
   * Starts the countdown from the given duration.
   * @param {number} totalMs - duration in milliseconds
   */
  start(totalMs) {
    try {
      this.stop(); // clear any existing interval
      this.#totalMs   = totalMs;
      this.#startedAt = Date.now();
      Logger.info(`TimerEngine: started — ${totalMs} ms`);

      this.#intervalId = setInterval(() => {
        try {
          const elapsed   = Date.now() - this.#startedAt;
          const remaining = this.#totalMs - elapsed;

          if (remaining <= 0) {
            this.stop();
            this.#onTick(0);
            this.#onFinish();
            Logger.info('TimerEngine: countdown finished');
          } else {
            this.#onTick(remaining);
          }
        } catch (tickErr) {
          Logger.error('TimerEngine: tick error — stopping engine', tickErr);
          this.stop();
        }
      }, TimerEngine.#TICK_MS);
    } catch (err) {
      Logger.error('TimerEngine.start — error', err);
    }
  }

  /** Stops the countdown without resetting state. */
  stop() {
    if (this.#intervalId !== null) {
      clearInterval(this.#intervalId);
      this.#intervalId = null;
      Logger.info('TimerEngine: stopped');
    }
  }

  /** @returns {boolean} */
  isRunning() { return this.#intervalId !== null; }
}

// ════════════════════════════════════════════════════════════
// InputController (S) — reads values from and manages input elements.
// Owns input field interaction only.
// ════════════════════════════════════════════════════════════
class InputController {
  #hhEl; #mmEl; #ssEl;

  /**
   * @param {HTMLInputElement} hhEl
   * @param {HTMLInputElement} mmEl
   * @param {HTMLInputElement} ssEl
   */
  constructor(hhEl, mmEl, ssEl) {
    this.#hhEl = hhEl;
    this.#mmEl = mmEl;
    this.#ssEl = ssEl;
    Logger.debug('InputController: constructed');
  }

  /**
   * Returns parsed integer values from the three input fields.
   * Defaults to 0 for empty or non-numeric input.
   * @returns {{ h: number, m: number, s: number }}
   */
  getValues() {
    return {
      h: parseInt(this.#hhEl.value, 10) || 0,
      m: parseInt(this.#mmEl.value, 10) || 0,
      s: parseInt(this.#ssEl.value, 10) || 0,
    };
  }

  /** Empties all three input fields. */
  clear() {
    try {
      this.#hhEl.value = '';
      this.#mmEl.value = '';
      this.#ssEl.value = '';
      Logger.debug('InputController: fields cleared');
    } catch (err) {
      Logger.error('InputController.clear — error', err);
    }
  }

  /**
   * Attaches an `input` event listener to all three fields.
   * Allows the caller to react to live user edits.
   * @param {function(): void} callback
   */
  addChangeListeners(callback) {
    try {
      [this.#hhEl, this.#mmEl, this.#ssEl].forEach(el => {
        el.addEventListener('input', callback);
      });
      Logger.debug('InputController: change listeners attached');
    } catch (err) {
      Logger.error('InputController.addChangeListeners — error', err);
    }
  }
}

// ════════════════════════════════════════════════════════════
// UIController (S + D) — orchestrates all components.
// Depends on abstractions injected at construction time (DIP).
// Handles user events and wires the data flow.
// ════════════════════════════════════════════════════════════
class UIController {
  #validator;
  #display;
  #audio;
  #alarm;
  #warning;
  #engine;
  #input;
  #startBtn;
  #clearBtn;
  static #URGENT_THRESHOLD_MS = 5_000; // last 5 s turns red

  /**
   * @param {{
   *   validator : TimerValidator,
   *   display   : TimerDisplay,
   *   audio     : AudioService,
   *   alarm     : AlarmController,
   *   warning   : WarningController,
   *   engine    : TimerEngine,
   *   input     : InputController,
   *   startBtn  : HTMLButtonElement,
   *   clearBtn  : HTMLButtonElement,
   * }} deps
   */
  constructor(deps) {
    this.#validator = deps.validator;
    this.#display   = deps.display;
    this.#audio     = deps.audio;
    this.#alarm     = deps.alarm;
    this.#warning   = deps.warning;
    this.#engine    = deps.engine;
    this.#input     = deps.input;
    this.#startBtn  = deps.startBtn;
    this.#clearBtn  = deps.clearBtn;
  }

  /** Wires all DOM event listeners. Call once after construction. */
  init() {
    try {
      this.#startBtn.addEventListener('click', () => this.#handleStart());
      this.#clearBtn.addEventListener('click', () => this.#handleClear());

      // Enter / Return key triggers start
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.#handleStart();
      });

      // Live preview: update display as user types
      this.#input.addChangeListeners(() => this.#handlePreview());

      Logger.info('UIController: initialised — listeners attached');
    } catch (err) {
      Logger.error('UIController.init — error', err);
    }
  }

  // ── Callbacks consumed by TimerEngine ───────────────────
  // Exposed as public arrow-function properties so that the
  // bootstrap can safely pass them as references before `this`
  // is fully resolved.

  /** Called by TimerEngine on every tick. */
  onTick = (remainingMs) => {
    try {
      this.#display.update(remainingMs);
      this.#display.setUrgent(remainingMs <= UIController.#URGENT_THRESHOLD_MS && remainingMs > 0);
    } catch (err) {
      Logger.error('UIController.onTick — error', err);
    }
  };

  /** Called by TimerEngine when the countdown reaches zero. */
  onFinish = () => {
    try {
      Logger.info('UIController: countdown finished');
      this.#display.update(0);
      this.#display.setUrgent(false);
      this.#audio.playAlarm();
      this.#alarm.show();
      this.#input.clear();
      this.#setRunning(false);
    } catch (err) {
      Logger.error('UIController.onFinish — error', err);
    }
  };

  // ── Private handlers ─────────────────────────────────────

  #handleStart() {
    try {
      if (this.#engine.isRunning()) {
        Logger.warn('UIController: start ignored — timer already running');
        return;
      }

      const { h, m, s } = this.#input.getValues();
      const result       = this.#validator.validate(h, m, s);

      if (!result.valid) {
        this.#warning.show(result.message);
        Logger.warn('UIController: invalid input', result.message);
        return;
      }

      this.#warning.hide();
      this.#alarm.hide();

      const totalMs = (h * 3_600 + m * 60 + s) * 1_000;
      this.#setRunning(true);
      this.#engine.start(totalMs);
      Logger.info('UIController: countdown started', { h, m, s, totalMs });
    } catch (err) {
      Logger.error('UIController.#handleStart — error', err);
    }
  }

  #handleClear() {
    try {
      this.#engine.stop();
      this.#display.reset();
      this.#input.clear();
      this.#alarm.hide();
      this.#warning.hide();
      this.#setRunning(false);
      Logger.info('UIController: timer cleared');
    } catch (err) {
      Logger.error('UIController.#handleClear — error', err);
    }
  }

  /** Previews the typed time on the display (only while stopped). */
  #handlePreview() {
    try {
      if (this.#engine.isRunning()) return;
      const { h, m, s } = this.#input.getValues();
      const totalMs = (h * 3_600 + m * 60 + s) * 1_000;
      this.#display.update(totalMs);
    } catch (err) {
      Logger.error('UIController.#handlePreview — error', err);
    }
  }

  /** Enables / disables the Start button based on running state. */
  #setRunning(isRunning) {
    this.#startBtn.disabled = isRunning;
    Logger.debug('UIController: running state →', isRunning);
  }
}

// ════════════════════════════════════════════════════════════
// Bootstrap — resolve DOM references, compose dependencies,
// and kick off the app.
// ════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  try {
    Logger.info('⏱️  Procrastination Punisher — initialising…');

    // ── Resolve DOM elements ─────────────────────────────
    const required = [
      'display-time', 'display-ms',
      'alert-banner', 'warning-msg',
      'input-hh', 'input-mm', 'input-ss',
      'btn-start', 'btn-clear',
    ];

    const els = {};
    for (const id of required) {
      const el = document.getElementById(id);
      if (!el) throw new Error(`Bootstrap: required element #${id} not found in DOM`);
      els[id] = el;
    }

    // ── Compose dependencies (Dependency Inversion) ──────
    const validator = new TimerValidator();
    const display   = new TimerDisplay(els['display-time'], els['display-ms']);
    const audio     = new AudioService();
    const alarm     = new AlarmController(els['alert-banner']);
    const warning   = new WarningController(els['warning-msg']);

    const input = new InputController(
      els['input-hh'],
      els['input-mm'],
      els['input-ss'],
    );

    // Forward-reference: engine callbacks delegate to uiController
    // which is assigned before the first tick ever fires.
    let uiController;

    const engine = new TimerEngine(
      (ms) => uiController?.onTick(ms),
      ()   => uiController?.onFinish(),
    );

    uiController = new UIController({
      validator, display, audio, alarm, warning,
      engine, input,
      startBtn: els['btn-start'],
      clearBtn: els['btn-clear'],
    });

    uiController.init();
    Logger.info('✅  App ready. Your deadlines are watching. 👁️');

  } catch (err) {
    console.error('%c[FATAL] App failed to initialise', 'color:#f87171;font-weight:bold;font-size:14px;', err);
  }
});
