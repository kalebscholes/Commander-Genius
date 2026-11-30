export type BrowserOS = 'macos' | 'windows' | 'linux';
export type ControlPresetId = 'macos' | 'classic' | 'zx' | 'wasd';
export type StoredControlMode = ControlPresetId | 'custom';

/** Matches enum InpCmd in GsKit/base/InputEvents.h */
export const INP_CMD = {
	LEFT: 0,
	RIGHT: 1,
	UP: 2,
	DOWN: 3,
	JUMP: 8,
	POGO: 9,
	FIRE: 10,
	STATUS: 12,
	BACK: 15
} as const;

const SDLK_SCANCODE_MASK = 1 << 30;

/** Matches SDL2 SDL_keycode.h values */
export const SDLK = {
	UNKNOWN: 0,
	BACKSPACE: 8,
	TAB: 9,
	RETURN: 13,
	ESCAPE: 27,
	SPACE: 32,
	A: 97,
	C: 99,
	D: 100,
	J: 106,
	K: 107,
	S: 115,
	W: 119,
	X: 120,
	Z: 122,
	CAPSLOCK: 57 | SDLK_SCANCODE_MASK,
	F1: 58 | SDLK_SCANCODE_MASK,
	F12: 69 | SDLK_SCANCODE_MASK,
	INSERT: 73 | SDLK_SCANCODE_MASK,
	HOME: 74 | SDLK_SCANCODE_MASK,
	PAGEUP: 75 | SDLK_SCANCODE_MASK,
	DELETE: 127,
	END: 77 | SDLK_SCANCODE_MASK,
	PAGEDOWN: 78 | SDLK_SCANCODE_MASK,
	RIGHT: 79 | SDLK_SCANCODE_MASK,
	LEFT: 80 | SDLK_SCANCODE_MASK,
	DOWN: 81 | SDLK_SCANCODE_MASK,
	UP: 82 | SDLK_SCANCODE_MASK,
	LCTRL: 224 | SDLK_SCANCODE_MASK,
	LSHIFT: 225 | SDLK_SCANCODE_MASK,
	LALT: 226 | SDLK_SCANCODE_MASK,
	LGUI: 227 | SDLK_SCANCODE_MASK,
	RCTRL: 228 | SDLK_SCANCODE_MASK,
	RSHIFT: 229 | SDLK_SCANCODE_MASK,
	RALT: 230 | SDLK_SCANCODE_MASK,
	RGUI: 231 | SDLK_SCANCODE_MASK
} as const;

export interface ActiveKeybindings {
	left: number;
	right: number;
	up: number;
	down: number;
	jump: number;
	pogo: number;
	fire: number;
	status: number;
	back: number;
}

export interface LobbyHotkeys {
	readyLabel: string;
	startLabel: string;
	readyTooltip: string;
	startTooltip: string;
}

export const PRESET_CODE_MAP: Record<ControlPresetId, number> = {
	classic: 0,
	macos: 1,
	zx: 2,
	wasd: 3
};

export const CONTROL_PRESETS: Record<ControlPresetId, ActiveKeybindings> = {
	classic: {
		left: SDLK.LEFT,
		right: SDLK.RIGHT,
		up: SDLK.UP,
		down: SDLK.DOWN,
		jump: SDLK.LCTRL,
		pogo: SDLK.LALT,
		fire: SDLK.SPACE,
		status: SDLK.RETURN,
		back: SDLK.ESCAPE
	},
	macos: {
		left: SDLK.LEFT,
		right: SDLK.RIGHT,
		up: SDLK.UP,
		down: SDLK.DOWN,
		jump: SDLK.LSHIFT,
		pogo: SDLK.LALT,
		fire: SDLK.SPACE,
		status: SDLK.RETURN,
		back: SDLK.ESCAPE
	},
	zx: {
		left: SDLK.LEFT,
		right: SDLK.RIGHT,
		up: SDLK.UP,
		down: SDLK.DOWN,
		jump: SDLK.Z,
		pogo: SDLK.X,
		fire: SDLK.SPACE,
		status: SDLK.RETURN,
		back: SDLK.ESCAPE
	},
	wasd: {
		left: SDLK.A,
		right: SDLK.D,
		up: SDLK.W,
		down: SDLK.S,
		jump: SDLK.SPACE,
		pogo: SDLK.J,
		fire: SDLK.K,
		status: SDLK.RETURN,
		back: SDLK.ESCAPE
	}
};

export interface NavigatorLike {
	userAgent?: string;
	platform?: string;
	userAgentData?: {
		platform?: string;
	};
}

export function detectBrowserOS(nav?: NavigatorLike): BrowserOS {
	const source: NavigatorLike | undefined =
		nav ?? (typeof navigator !== 'undefined' ? (navigator as unknown as NavigatorLike) : undefined);

	if (!source) return 'windows';

	const platform = (source.userAgentData?.platform ?? source.platform ?? '').toLowerCase();
	const ua = (source.userAgent ?? '').toLowerCase();

	if (platform.includes('mac') || /macintosh|mac os x|macintel|darwin/.test(ua)) {
		return 'macos';
	}
	if (platform.includes('win') || ua.includes('windows')) {
		return 'windows';
	}
	if (platform.includes('linux') || ua.includes('linux') || ua.includes('x11')) {
		return 'linux';
	}
	return 'windows';
}

export function getDefaultPresetForOS(os: BrowserOS): ControlPresetId {
	return os === 'macos' ? 'macos' : 'classic';
}

export function getOsBadgeLabel(os: BrowserOS): string {
	switch (os) {
		case 'macos':
			return 'MACOS';
		case 'linux':
			return 'LINUX';
		default:
			return 'WIN';
	}
}

export function getPresetBindings(preset: ControlPresetId): ActiveKeybindings {
	return { ...CONTROL_PRESETS[preset] };
}

export function matchControlPreset(bindings: ActiveKeybindings): StoredControlMode {
	for (const id of ['macos', 'classic', 'zx', 'wasd'] as ControlPresetId[]) {
		const p = CONTROL_PRESETS[id];
		if (
			bindings.left === p.left &&
			bindings.right === p.right &&
			bindings.up === p.up &&
			bindings.down === p.down &&
			bindings.jump === p.jump &&
			bindings.pogo === p.pogo &&
			bindings.fire === p.fire &&
			bindings.status === p.status &&
			bindings.back === p.back
		) {
			return id;
		}
	}
	return 'custom';
}

export function formatSdlKeyLabel(keycode: number, os: BrowserOS): string {
	if (!keycode || keycode === SDLK.UNKNOWN) return 'UNBOUND';

	const isMac = os === 'macos';

	switch (keycode) {
		case SDLK.LCTRL:
		case SDLK.RCTRL:
			return isMac ? '⌃ CTRL' : 'CTRL';
		case SDLK.LSHIFT:
		case SDLK.RSHIFT:
			return isMac ? '⇧ SHIFT' : 'SHIFT';
		case SDLK.LALT:
		case SDLK.RALT:
			return isMac ? '⌥ OPT' : 'ALT';
		case SDLK.LGUI:
		case SDLK.RGUI:
			return isMac ? '⌘ CMD' : 'SUPER';
		case SDLK.RETURN:
			return isMac ? 'RETURN' : 'ENTER';
		case SDLK.SPACE:
			return 'SPACE';
		case SDLK.ESCAPE:
			return 'ESC';
		case SDLK.TAB:
			return 'TAB';
		case SDLK.BACKSPACE:
			return isMac ? 'DELETE' : 'BKSP';
		case SDLK.DELETE:
			return 'DEL';
		case SDLK.CAPSLOCK:
			return 'CAPS';
		case SDLK.LEFT:
			return '←';
		case SDLK.RIGHT:
			return '→';
		case SDLK.UP:
			return '↑';
		case SDLK.DOWN:
			return '↓';
		case SDLK.HOME:
			return 'HOME';
		case SDLK.END:
			return 'END';
		case SDLK.PAGEUP:
			return 'PGUP';
		case SDLK.PAGEDOWN:
			return 'PGDN';
		case SDLK.INSERT:
			return 'INS';
	}

	// Function keys F1..F12
	if (keycode >= SDLK.F1 && keycode <= SDLK.F12) {
		return `F${keycode - SDLK.F1 + 1}`;
	}

	// Printable ASCII (letters, digits, punctuation)
	if (keycode >= 33 && keycode <= 126) {
		return String.fromCharCode(keycode).toUpperCase();
	}

	return `KEY#${keycode}`;
}

export function formatMoveBindingLabel(bindings: ActiveKeybindings, os: BrowserOS): string {
	if (
		bindings.left === SDLK.LEFT &&
		bindings.right === SDLK.RIGHT &&
		bindings.up === SDLK.UP &&
		bindings.down === SDLK.DOWN
	) {
		return 'ARROWS';
	}
	if (
		bindings.up === SDLK.W &&
		bindings.left === SDLK.A &&
		bindings.down === SDLK.S &&
		bindings.right === SDLK.D
	) {
		return 'WASD';
	}
	return [bindings.left, bindings.right, bindings.up, bindings.down]
		.map((k) => formatSdlKeyLabel(k, os))
		.join('/');
}

export function hasMacOsArrowConflict(bindings: ActiveKeybindings, os: BrowserOS): boolean {
	if (os !== 'macos') return false;

	const arrowKeys: number[] = [SDLK.LEFT, SDLK.RIGHT, SDLK.UP, SDLK.DOWN];
	const usesArrows =
		arrowKeys.includes(bindings.left) ||
		arrowKeys.includes(bindings.right) ||
		arrowKeys.includes(bindings.up) ||
		arrowKeys.includes(bindings.down);

	if (!usesArrows) return false;

	const ctrlKeys: number[] = [SDLK.LCTRL, SDLK.RCTRL];
	return (
		ctrlKeys.includes(bindings.jump) ||
		ctrlKeys.includes(bindings.pogo) ||
		ctrlKeys.includes(bindings.fire) ||
		ctrlKeys.includes(bindings.status)
	);
}

export function getLobbyHotkeys(os: BrowserOS): LobbyHotkeys {
	if (os === 'macos') {
		return {
			readyLabel: '⌥R',
			startLabel: '⌥S',
			readyTooltip: 'Option+R (or Fn+F5)',
			startTooltip: 'Option+S (or Fn+F10)'
		};
	}
	return {
		readyLabel: 'F5',
		startLabel: 'F10',
		readyTooltip: 'F5',
		startTooltip: 'F10'
	};
}
