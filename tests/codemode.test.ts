import assert from "node:assert/strict";
import test from "node:test";
import { harness, lines, row, tagTheme } from "./helpers.ts";

const script = { code: "return privateScript()" };
const read = { name: "read", args: '{"path":"file.ts"}', status: "ok" };
const shell = { name: "bash", args: '{"command":"git status"}', status: "ok" };
const failed = { ...read, status: "error", error: "Missing file" };
const summary = "compact-transcript-summary";

async function session() {
	const transcript = harness();
	await transcript.startSession();
	await transcript.emit("agent_start");
	return transcript;
}

test("parallel scripts isolate pending slots and break ordinary read groups", async () => {
	const transcript = await session();
	const before = await transcript.start("before", "read", { path: "before" });
	await transcript.finish("before");
	const first = await transcript.start("first", "codemode", script);
	const second = await transcript.start("second", "codemode", script);
	assert.match(row(first), /codemode \{running\}/);
	const pending = { ...read, id: "first/?", status: "running" };
	const update = { toolCallId: "first", partialResult: { details: { calls: [pending, pending, shell] } } };
	await transcript.emit("tool_execution_update", update);
	await transcript.emit("tool_execution_update", update);
	assert.deepEqual(lines(first), ["◆ 2× read file.ts {running}", "◆ $ git status"]);
	await transcript.finish("second", { details: { calls: [read] } });
	await transcript.finish("first", { details: { calls: [read, read, shell] } });
	const after = await transcript.start("after", "read", { path: "after" });
	assert.match(row(before), /^◆ read before/);
	assert.match(row(after), /^◆ read after/);
	assert.equal(row(second), "◆ read file.ts");
	assert.deepEqual(lines(first), ["◆ 2× read file.ts", "◆ $ git status"]);
	await transcript.finish("after");
	await transcript.emit("agent_end");
	const totals = transcript.entries.find(entry => entry.type === summary)!.data;
	assert.equal(totals.reads, 3);
	assert.equal(totals.commands, 1);
	assert.equal(totals.others, 0);
});

test("live events enrich snapshots by real ID without summing overlapping durations", async context => {
	context.mock.timers.enable({ apis: ["Date"], now: 10000 });
	const transcript = await session();
	const component = await transcript.start("script", "codemode", script);
	const children = ["first", "second"].map(path => ({
		parentToolCallId: "script", toolCallId: `script/${path}`, toolName: "read", args: { path },
	}));
	for (const child of children) await transcript.emit("tool_execution_start", child);
	assert.match(row(component), /2× read second/);
	context.mock.timers.tick(1200);
	for (const child of children.toReversed()) {
		const result = { content: [{ type: "text", text: child.args.path }] };
		await transcript.emit("tool_execution_end", { ...child, result, isError: false });
	}
	assert.equal(lines(component)[1], "◆ codemode {running}");
	const calls = children.map(child => ({ ...read, id: child.toolCallId, args: "truncated", durationMs: 1200 }));
	await transcript.finish("script", { details: { calls } });
	assert.equal(row(component), "◆ 2× read second {second · 1s}");
	await transcript.emit("agent_end");
	assert.equal(transcript.entries.find(entry => entry.type === summary)!.data.reads, 2);
});

for (const scenario of [
	{ name: "caught", error: "", independent: false },
	{ name: "propagated", error: "Missing file", independent: false },
	{ name: "independent", error: "Invalid input", independent: true },
]) {
	test(`${scenario.name} error preserves failed children and counts each failure once`, async () => {
		const transcript = await session();
		const component = await transcript.start("parent", "codemode", script);
		const calls = [read, failed, read, { ...shell, status: "cancelled" }, { name: "models.classify", status: "ok" }];
		const text = `Output:\nScript error:\nError: ${scenario.error}\n    at example\n\nTool calls made before the failure`;
		await transcript.finish("parent", { details: { calls }, isError: !!scenario.error, content: [{ type: "text", text }] });
		const expected = ["◆ read file.ts", "◆ read file.ts", "  └─ FAILED  Missing file", "◆ read file.ts", "◆ $ git status", "  └─ CANCELLED  Call cancelled.", "◆ models.classify"];
		if (scenario.independent) expected.push("◆ codemode", "  └─ FAILED  Invalid input");
		assert.deepEqual(lines(component), expected);
		await transcript.emit("agent_end");
		const totals = transcript.entries.find(entry => entry.type === summary)!.data;
		assert.equal(totals.failed, scenario.independent ? 3 : 2);
		assert.equal(totals.others, scenario.independent ? 2 : 1);
		assert.equal(totals.reads, 1);
	});
}

test("replay handles missing arguments, narrow rows, expansion and disabled rendering without counting", async () => {
	const transcript = await session();
	const calls = [null, { ...read, args: "{..." }, shell];
	const component = transcript.restore("saved", "codemode", script, { details: { calls } });
	const expected = ["◆ read", "◆ $ git status"];
	assert.deepEqual(lines(component), expected);
	assert.ok(lines(component, 6).every(line => line.length <= 6));
	const click = { type: "click", button: "left", y: 1 } as Parameters<typeof component.handleMouse>[0];
	assert.deepEqual(component.handleMouse(click), { handled: true });
	assert.notDeepEqual(lines(component), expected);
	component.setExpanded(false);
	assert.deepEqual(lines(component), expected);
	await transcript.command("off");
	assert.notDeepEqual(lines(component), expected);
	await transcript.command("on");
	assert.deepEqual(lines(component), expected);
	await transcript.emit("agent_end");
	assert.ok(!transcript.entries.some(entry => entry.type === summary));
	await transcript.startSession();
	assert.equal(row(transcript.restore("saved", "codemode", script)), "◆ codemode");
});

test("the thought line follows all operations and does not expand the script", async () => {
	const transcript = await session();
	const component = await transcript.start("parent", "codemode", script);
	await transcript.finish("parent", { details: { calls: [read, shell] } });
	Reflect.set(Reflect.get(globalThis, Symbol.for("pi-compact-transcript.state")), "thinkingHidden", true);
	await transcript.emit("message_update", {
		assistantMessageEvent: { type: "thinking_delta" },
		message: { content: [{ type: "thinking", thinking: "Considering the files" }] },
	});
	assert.deepEqual(lines(component), ["◆ read file.ts", "◆ $ git status", "  ↳ Considering the files"]);
	const click = { type: "click", button: "left", y: 2 } as Parameters<typeof component.handleMouse>[0];
	assert.equal(component.handleMouse(click), undefined);
	await transcript.emit("agent_end");
});

test("childless scripts count once and failed edits retain their error instead of diff stats", async () => {
	const transcript = harness({ theme: tagTheme });
	await transcript.startSession();
	await transcript.emit("agent_start");
	await transcript.start("empty", "codemode", script);
	await transcript.finish("empty");
	const component = await transcript.start("edit", "codemode", script);
	const args = JSON.stringify({ path: "file", edits: [{ oldText: "old", newText: "new" }] });
	await transcript.finish("edit", { details: { calls: [{ ...failed, name: "edit", args }] } });
	assert.match(lines(component)[0], /<error>◆ <\/error>/);
	assert.match(lines(component)[1], /Missing file/);
	await transcript.emit("agent_end");
	const totals = transcript.entries.find(entry => entry.type === summary)!.data;
	assert.equal(totals.others, 1);
	assert.equal(totals.edits, 1);
});
