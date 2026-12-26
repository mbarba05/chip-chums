/**
 * Speech and emote bubbles that float above a character's head.
 * Each character shows at most one bubble; a new one replaces the old.
 */
import type { Emote } from '@chip-chums/shared';
import * as THREE from 'three';
import { FONT, PALETTE, canvasTexture, noOutline } from '../style/toon';

export const EMOTE_ICONS: Readonly<Record<Emote, string>> = {
  wave: '👋',
  cheer: '🎉',
  laugh: '😂',
  cry: '😢',
  angry: '😠',
  heart: '❤️',
};

const BUBBLE_NAME = 'bubble';

/** Split text into lines that fit `maxWidth` pixels (at most `maxLines`, ellipsized). */
export function wrapText(
  measure: (s: string) => number,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= maxWidth || !line) {
      line = next;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1]!.replace(/\s*\S*$/, '')}…`;
  }
  return lines;
}

function bubbleSprite(text: string, big: boolean): THREE.Sprite {
  const W = 512;
  const fontSize = big ? 120 : 34;
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = `800 ${fontSize}px ${FONT}`;
  const lines = big ? [text] : wrapText((s) => probe.measureText(s).width, text, W - 60);
  const lineH = fontSize * 1.2;
  const H = Math.ceil(lines.length * lineH + 50);
  const tex = canvasTexture(W, H, (g, w, h) => {
    g.font = `800 ${fontSize}px ${FONT}`;
    const width = big
      ? 170
      : Math.min(w - 8, Math.max(...lines.map((l) => g.measureText(l).width)) + 44);
    const x = (w - width) / 2;
    g.beginPath();
    g.roundRect(x, 4, width, h - 26, 26);
    g.moveTo(w / 2 - 14, h - 23);
    g.lineTo(w / 2, h - 4);
    g.lineTo(w / 2 + 14, h - 23);
    g.fillStyle = '#ffffff';
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = PALETTE.ink;
    g.stroke();
    g.fillStyle = PALETTE.ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    lines.forEach((l, i) => g.fillText(l, w / 2, 4 + lineH * (i + 0.5) + 6));
  });
  const sprite = new THREE.Sprite(
    noOutline(new THREE.SpriteMaterial({ map: tex, depthWrite: false })),
  );
  const scale = 2.6 / W;
  sprite.scale.set(W * scale, H * scale, 1);
  sprite.position.y = 3.75 + (H * scale) / 2;
  sprite.name = BUBBLE_NAME;
  sprite.renderOrder = 10;
  return sprite;
}

/** Show a bubble above `character` for a few seconds (chat text or an emote icon). */
export function showBubble(
  character: THREE.Object3D,
  content: { text: string } | { emote: Emote },
): void {
  character.getObjectByName(BUBBLE_NAME)?.removeFromParent();
  const isEmote = 'emote' in content;
  const sprite = bubbleSprite(isEmote ? EMOTE_ICONS[content.emote] : content.text, isEmote);
  character.add(sprite);
  // Their mouth moves for as long as it'd take to say (seconds; see buildCharacter).
  if (!isEmote) character.userData.say = Math.min(5, 0.6 + content.text.length * 0.055);
  const ms = isEmote
    ? 2000
    : Math.min(9000, 3500 + ('text' in content ? content.text.length * 60 : 0));
  setTimeout(() => {
    if (sprite.parent === character) sprite.removeFromParent();
    sprite.material.map?.dispose();
    sprite.material.dispose();
  }, ms);
}
