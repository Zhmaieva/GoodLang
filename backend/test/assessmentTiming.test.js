import assert from "node:assert/strict";
import {test} from "node:test";
import {execFileSync} from "node:child_process";
import {createAssessmentTiming} from "../core/assessmentTiming.js";

// A deterministic 45-second example verifies attribution without any network or sleeps.
test("timing separates AI, dictionary and quota latency without logging learner data", async () => {
    let clock = 0;
    const reports = [];
    const headers = {};
    const timing = createAssessmentTiming({now: () => clock, report: value => reports.push(value)});
    timing.details({model: "test-model", effort: "low", path: "ai", source: "private source", answer: "private answer", accountId: "private id"});
    await timing.measure("quota_check", async () => {clock += 100;});
    await timing.measure("assessment", async () => {
        await timing.measure("sample_cache", async () => {clock += 150;});
        await timing.measure("dictionary", async () => {clock += 250;});
        await timing.measure("ai", async () => {clock += 44000;});
    });
    await timing.measure("quota_consume", async () => {clock += 300;});
    await timing.measure("usage", async () => {clock += 200;});
    const res = {setHeader: (name, value) => {headers[name] = value;}};
    timing.finish(res);
    timing.finish(res);
    assert.equal(reports.length, 1);
    assert.equal(reports[0].ms.ai, 44000);
    assert.equal(reports[0].ms.total, 45000);
    assert.equal(reports[0].ms.assessment, 44400);
    assert.match(headers["Server-Timing"], /ai;dur=44000/);
    assert.doesNotMatch(JSON.stringify(reports), /private/);
});

test("failed stages retain their elapsed time and diagnostic failures do not replace feedback", async () => {
    let clock = 0, report;
    const timing = createAssessmentTiming({now: () => clock, report: value => {report = value; throw Error("logging offline");}});
    await assert.rejects(timing.measure("ai", async () => {clock = 123; throw Error("provider offline");}), /provider offline/);
    timing.finish({headersSent: true, setHeader: () => assert.fail("already sent")});
    assert.equal(report.ms.ai, 123);
});

test("evaluation effort is configurable with a low default, without changing the model", () => {
    for (const [value, expected] of [["", "low"], ["medium", "medium"], ["high", "high"], ["invalid", "low"]]) {
        const output = execFileSync(process.execPath, ["--input-type=module", "-e",
            'const s=await import("./backend/core/assessmentSettings.js"); console.log(JSON.stringify(s));'], {
            cwd: new URL("../../", import.meta.url),
            env: {...process.env, OPENAI_EVALUATION_MODEL: "test-evaluation-model", OPENAI_EVALUATION_REASONING_EFFORT: value}, encoding: "utf8",
        });
        const settings = JSON.parse(output.trim());
        assert.equal(settings.OPENAI_EVALUATION_MODEL, "test-evaluation-model");
        assert.equal(settings.OPENAI_EVALUATION_REASONING_EFFORT, expected);
    }
});
