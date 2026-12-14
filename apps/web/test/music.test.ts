// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { INTRO, QUEUE, setScene } from '../src/music.ts';
import { setSoundOn } from '../src/sound.ts';

describe('music', () => {
  let el: HTMLMediaElement;
  const play = vi.fn(() => Promise.resolve());
  const pause = vi.fn();
  const path = () => new URL(el.src).pathname;

  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
    vi.spyOn(globalThis, 'Audio').mockImplementation(function () {
      return (el = document.createElement('audio'));
    });
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause);
  });

  it('loops the intro in menus and queues every other track in a game', () => {
    setScene('menu');
    expect(path()).toBe(INTRO);
    expect(el.loop).toBe(true);

    setScene('game');
    expect(el.loop).toBe(false);
    const heard = [path()];
    for (let i = 1; i < QUEUE.length; i++) {
      el.dispatchEvent(new Event('ended'));
      heard.push(path());
    }
    expect([...heard].sort()).toEqual([...QUEUE].sort());
    el.dispatchEvent(new Event('ended'));
    expect(path()).toBe(heard[0]);
  });

  it('follows the sound button', () => {
    setScene('menu');
    pause.mockClear();
    setSoundOn(false);
    expect(pause).toHaveBeenCalled();
    play.mockClear();
    setSoundOn(true);
    expect(play).toHaveBeenCalled();
  });

  it('gives up when no file can be played', () => {
    setScene('menu');
    setScene('game');
    play.mockClear();
    for (let i = 0; i < 20; i++) el.dispatchEvent(new Event('error'));
    expect(play).toHaveBeenCalledTimes(QUEUE.length - 1);
  });
});
