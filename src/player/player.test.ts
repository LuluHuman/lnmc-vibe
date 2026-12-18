import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import type { SubsonicClient } from "@/lib/subsonic/client";
import type { Song } from "@/lib/subsonic/types";
import { Queue } from "./Queue";
import { Scrobbler } from "./Scrobbler";

const songs = (n: number, prefix = "s"): Song[] => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, title: `${prefix}${i}`, duration: 200 }));
const ids = (items: { song: Song }[]) => items.map((i) => i.song.id);

describe("Queue", () => {
    test("loads a context and walks it", () => {
        const q = new Queue();
        q.loadContext({ type: "album", name: "A" }, songs(4), 1);
        expect(q.getCurrent()?.song.id).toBe("s1");
        expect(ids(q.getNext(5))).toEqual(["s2", "s3"]);
        expect(q.next()?.song.id).toBe("s2");
        expect(ids(q.getPrevious(5))).toEqual(["s1"]);
        expect(q.previous()?.song.id).toBe("s1");
        expect(ids(q.getNext(5))).toEqual(["s2", "s3"]);
    });

    test("user queue plays before the context and is kept separate", () => {
        const q = new Queue();
        q.loadContext({ type: "album", name: "A" }, songs(3), 0);
        q.addToQueue(songs(2, "u"));
        q.playNext(songs(1, "n"));
        const snap = q.getSnapshot();
        expect(ids(snap.userQueue)).toEqual(["n0", "u0", "u1"]);
        expect(ids(snap.contextUpcoming)).toEqual(["s1", "s2"]);
        expect(q.next()?.song.id).toBe("n0");
        expect(q.next()?.song.id).toBe("u0");
        // Going back from a user-queue track puts it back at the front of the user queue.
        expect(q.previous()?.song.id).toBe("n0");
        expect(ids(q.getSnapshot().userQueue)).toEqual(["u0", "u1"]);
        q.next();
        q.next();
        expect(q.next()?.song.id).toBe("s1");
    });

    test("previous from a context track after a user-queue track keeps the context position", () => {
        const q = new Queue();
        q.loadContext({ type: "album", name: "A" }, songs(3), 0);
        q.addToQueue(songs(1, "u"));
        q.next(); // u0
        q.next(); // s1
        expect(q.getCurrent()?.song.id).toBe("s1");
        expect(q.previous()?.song.id).toBe("u0");
        expect(ids(q.getNext(5))).toEqual(["s1", "s2"]);
    });

    test("end of queue returns null and keeps the current track", () => {
        const q = new Queue();
        q.loadContext({ type: "album", name: "A" }, songs(2), 1);
        expect(q.next()).toBeNull();
        expect(q.getCurrent()?.song.id).toBe("s1");
    });

    test("repeat all wraps, repeat one replays only on auto-advance", () => {
        const q = new Queue();
        q.loadContext({ type: "album", name: "A" }, songs(2), 1);
        q.setRepeat("all");
        expect(ids(q.getNext(3))).toEqual(["s0", "s1"]);
        expect(q.next()?.song.id).toBe("s0");
        q.setRepeat("one");
        expect(q.next(true)?.song.id).toBe("s0");
        expect(q.next(false)?.song.id).toBe("s1");
    });

    test("shuffle keeps the current track and every other track exactly once", () => {
        const q = new Queue();
        q.loadContext({ type: "album", name: "A" }, songs(20), 5);
        q.setShuffle(true);
        expect(q.getCurrent()?.song.id).toBe("s5");
        const upcoming = ids(q.getNext(50));
        expect(upcoming.length).toBe(19);
        expect(new Set(upcoming).size).toBe(19);
        expect(upcoming).not.toContain("s5");
        q.setShuffle(false);
        expect(ids(q.getNext(2))).toEqual(["s6", "s7"]);
    });

    test("jumpTo a user-queue item drops the ones before it; a context item keeps the user queue", () => {
        const q = new Queue();
        q.loadContext({ type: "album", name: "A" }, songs(5), 0);
        q.addToQueue(songs(3, "u"));
        const target = q.getSnapshot().userQueue[1];
        q.jumpTo(target.uid);
        expect(q.getCurrent()?.song.id).toBe("u1");
        expect(ids(q.getSnapshot().userQueue)).toEqual(["u2"]);
        const ctxItem = q.getSnapshot().contextUpcoming[2];
        q.jumpTo(ctxItem.uid);
        expect(q.getCurrent()?.song.id).toBe("s3");
        expect(ids(q.getSnapshot().userQueue)).toEqual(["u2"]);
    });

    test("remove takes items out of both parts", () => {
        const q = new Queue();
        q.loadContext({ type: "album", name: "A" }, songs(4), 0);
        q.addToQueue(songs(1, "u"));
        const snap = q.getSnapshot();
        q.remove(snap.userQueue[0].uid);
        q.remove(snap.contextUpcoming[1].uid);
        expect(ids(q.getNext(5))).toEqual(["s1", "s3"]);
    });
});

describe("Scrobbler", () => {
    let calls: { kind: string; args: unknown[] }[];
    let client: SubsonicClient;

    beforeEach(() => {
        jest.useFakeTimers();
        clock = 1_000_000;
        calls = [];
        client = {
            scrobble: (...args: unknown[]) => (calls.push({ kind: "scrobble", args }), Promise.resolve({})),
            reportPlayback: (...args: unknown[]) => (calls.push({ kind: "report", args }), Promise.resolve({})),
        } as unknown as SubsonicClient;
    });
    afterEach(() => jest.useRealTimers());

    // Wall clock and timers move together.
    let clock = 0;
    const now = () => clock;
    const advance = (ms: number) => {
        for (let left = ms; left > 0; left -= 100) {
            const step = Math.min(100, left);
            clock += step;
            jest.advanceTimersByTime(step);
        }
    };
    const submissions = () => calls.filter((c) => c.kind === "scrobble" && c.args[2] === true);

    test("scrobbles after 50% of a short track, counting wall-clock time only while playing", () => {
        const s = new Scrobbler(client, () => 0, now);
        s.trackStarted({ id: "a", title: "a", duration: 100 }, true);
        advance(30_000);
        s.paused();
        advance(600_000); // paused time does not count
        expect(submissions().length).toBe(0);
        s.resumed();
        advance(19_000);
        expect(submissions().length).toBe(0);
        advance(1_100);
        expect(submissions().length).toBe(1);
        expect(submissions()[0].args[0]).toBe("a");
    });

    test("caps the threshold at 2 minutes and ignores seeking", () => {
        const s = new Scrobbler(client, () => 0, now);
        s.trackStarted({ id: "b", title: "b", duration: 600 }, true);
        s.seeked();
        advance(119_000);
        expect(submissions().length).toBe(0);
        advance(1_100);
        expect(submissions().length).toBe(1);
    });

    test("a skipped track below the threshold is not scrobbled", () => {
        const s = new Scrobbler(client, () => 0, now);
        s.trackStarted({ id: "c", title: "c", duration: 200 }, true);
        advance(40_000);
        s.trackStarted({ id: "d", title: "d", duration: 200 }, true);
        expect(submissions().length).toBe(0);
    });

    test("uses playbackReport with ignoreScrobble when the server supports it", () => {
        const s = new Scrobbler(client, () => 12_000, now);
        s.setPlaybackReportSupported(true);
        s.trackStarted({ id: "e", title: "e", duration: 200 }, true);
        const reports = calls.filter((c) => c.kind === "report");
        expect(reports.map((r) => r.args[2])).toEqual(["starting", "playing"]);
        expect((reports[0].args[3] as { ignoreScrobble: boolean }).ignoreScrobble).toBe(true);
    });
});
