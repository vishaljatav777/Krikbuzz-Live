import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { loadConfig } from '../config.js';
import { createApp, type AppInstance } from '../app.js';
import { computeScoreboard } from '../cricket.js';

describe('Complete 20-over T20 match rules & lifecycle', () => {
  let mongo: MongoMemoryServer;
  let instance: AppInstance;

  before(async () => {
    mongo = await MongoMemoryServer.create();
    instance = await createApp(
      loadConfig({
        port: 0,
        mongodbUri: mongo.getUri(),
        mongodbDbName: `krikbuzz_t20_test_${Date.now()}`,
        simulatorEnabled: false,
        simulatorOversPerInnings: 20,
        redisUrl: '',
        geminiApiKey: '',
        groqApiKey: '',
        openRouterApiKey: '',
      }),
    );
  });

  after(async () => {
    await instance.close();
    await mongo.stop();
  });

  it('plays a complete 20.0 + 20.0 T20 match with valid winner, bowler limits, and powerplay', async () => {
    await instance.simulator.resetMatch('demo');
    const match = (await instance.db.getMatch('demo'))!;
    assert.equal(match.oversPerInnings, 20);

    // Innings 1: 120 legal balls — 1 run each = 120/0 (20.0 overs)
    for (let i = 0; i < 120; i += 1) {
      await instance.simulator.deliverBall('demo', { runs: 1 });
    }

    let balls = await instance.db.getBallsForCycle('demo', match.currentCycle);
    let sb = computeScoreboard(match, balls);
    assert.equal(sb.inningsList[0].completed, true);
    assert.equal(sb.inningsList[0].legalBalls, 120);
    assert.equal(sb.inningsList[0].overs, '20.0');
    assert.equal(sb.inningsList[0].runs, 120);
    assert.equal(sb.inningsList[0].wickets, 0);
    assert.equal(sb.inningsList[0].powerplay?.overs, 6);
    assert.equal(sb.inningsList[0].powerplay?.runs, 36);
    assert.equal(sb.target, 121);
    assert.equal(sb.currentInnings, 2);

    // Every bowler in Innings 1 bowled at most 4 overs (24 legal balls)
    for (const bw of sb.inningsList[0].bowlers) {
      assert.ok(bw.legalBalls <= 24, `${bw.name} exceeded 4-over T20 limit: ${bw.legalBalls} balls`);
    }

    // No bowler bowled consecutive overs in Innings 1
    const inn1Overs = balls
      .filter((b) => b.innings === 1)
      .reduce((acc, b) => {
        if (!acc.has(b.over)) acc.set(b.over, b.bowler);
        return acc;
      }, new Map<number, string>());
    for (let ov = 2; ov <= 20; ov += 1) {
      assert.notEqual(inn1Overs.get(ov), inn1Overs.get(ov - 1), `Bowler bowled consecutive overs ${ov - 1} & ${ov}`);
    }

    // Innings 2: 119 dot balls + 1 single = 110/0? Let's make 115 runs (115x 1 + 5x 0) -> India wins by 5 runs
    for (let i = 0; i < 115; i += 1) {
      await instance.simulator.deliverBall('demo', { runs: 1 });
    }
    for (let i = 0; i < 5; i += 1) {
      await instance.simulator.deliverBall('demo', { runs: 0 });
    }

    balls = await instance.db.getBallsForCycle('demo', match.currentCycle);
    sb = computeScoreboard(match, balls);
    assert.equal(sb.status, 'completed');
    assert.equal(sb.inningsList[1].overs, '20.0');
    assert.equal(sb.inningsList[1].runs, 115);
    assert.equal(sb.resultText, 'India won by 5 runs');
  });

  it('stops innings 1 immediately on 10th wicket (all out) and transitions cleanly to innings 2', async () => {
    await instance.simulator.resetMatch('demo');
    const match = (await instance.db.getMatch('demo'))!;

    // Score 40 runs then lose all 10 wickets (over 2.4)
    for (let i = 0; i < 10; i += 1) {
      await instance.simulator.deliverBall('demo', { runs: 4 });
    }
    for (let w = 0; w < 10; w += 1) {
      await instance.simulator.deliverBall('demo', { wicket: true, wicketType: 'bowled' });
    }

    let balls = await instance.db.getBallsForCycle('demo', match.currentCycle);
    let sb = computeScoreboard(match, balls);
    assert.equal(sb.inningsList[0].completed, true);
    assert.equal(sb.inningsList[0].wickets, 10);
    assert.equal(sb.inningsList[0].runs, 40);
    assert.equal(sb.inningsList[0].overs, '3.2');
    assert.equal(sb.target, 41);

    // Next ball must automatically start Innings 2 with Australia batting (target 41)
    await instance.simulator.deliverBall('demo', { runs: 6 });
    balls = await instance.db.getBallsForCycle('demo', match.currentCycle);
    sb = computeScoreboard(match, balls);
    assert.equal(sb.currentInnings, 2);
    assert.equal(sb.battingTeam, 'Australia');
    assert.equal(sb.runs, 6);
    assert.equal(sb.runsNeeded, 35);

    // Finish the chase early: 4 more sixes (24) + 2 fours (8) + 3 ones (3) = 41 runs, losing 3 wickets => won by 7 wickets
    await instance.simulator.deliverBall('demo', { wicket: true, wicketType: 'caught' });
    await instance.simulator.deliverBall('demo', { wicket: true, wicketType: 'lbw' });
    await instance.simulator.deliverBall('demo', { wicket: true, wicketType: 'caught' });
    for (let i = 0; i < 5; i += 1) {
      await instance.simulator.deliverBall('demo', { runs: 6 });
    }
    await instance.simulator.deliverBall('demo', { runs: 4 });
    await instance.simulator.deliverBall('demo', { runs: 1 });

    balls = await instance.db.getBallsForCycle('demo', match.currentCycle);
    sb = computeScoreboard(match, balls);
    assert.equal(sb.status, 'completed');
    assert.equal(sb.inningsList[1].runs, 41);
    assert.equal(sb.inningsList[1].wickets, 3);
    assert.equal(sb.resultText, 'Australia won by 7 wickets');
  });

  it('handles an exact T20 tie cleanly', async () => {
    await instance.simulator.resetMatch('demo');
    const match = (await instance.db.getMatch('demo'))!;

    // Both innings score 120 in 20.0 overs
    for (let i = 0; i < 120; i += 1) {
      await instance.simulator.deliverBall('demo', { runs: 1 });
    }
    for (let i = 0; i < 120; i += 1) {
      await instance.simulator.deliverBall('demo', { runs: 1 });
    }

    const balls = await instance.db.getBallsForCycle('demo', match.currentCycle);
    const sb = computeScoreboard(match, balls);
    assert.equal(sb.status, 'completed');
    assert.equal(sb.inningsList[0].runs, 120);
    assert.equal(sb.inningsList[1].runs, 120);
    assert.equal(sb.resultText, 'Match tied!');
  });

  it('recovers after a wicket without putting a dismissed batter back on strike and rotates strike on odd leg-byes', async () => {
    await instance.simulator.resetMatch('demo');
    const match = (await instance.db.getMatch('demo'))!;

    // Ball 1: 1 leg bye -> Rohit Sharma & Virat Kohli MUST rotate strike (Virat on strike next)
    const b1 = await instance.simulator.deliverBall('demo', { extraType: 'leg_bye', runs: 1 });
    assert.equal(b1.batter, 'Rohit Sharma');
    const b2 = await instance.simulator.deliverBall('demo', { wicket: true, wicketType: 'bowled' });
    assert.equal(b2.batter, 'Virat Kohli');
    assert.equal(b2.dismissedBatter, 'Virat Kohli');

    // Simulate server restart by clearing simulator in-memory state
    (instance.simulator as unknown as { states: Map<string, unknown> }).states.clear();

    // Ball 3 must bring in Suryakumar Yadav — NOT the dismissed Virat Kohli!
    const b3 = await instance.simulator.deliverBall('demo', { runs: 0 });
    assert.equal(b3.batter, 'Suryakumar Yadav');
    assert.notEqual(b3.batter, 'Virat Kohli');
    assert.notEqual(b3.nonStriker, 'Virat Kohli');

    const balls = await instance.db.getBallsForCycle('demo', match.currentCycle);
    const sb = computeScoreboard(match, balls);
    assert.equal(sb.inningsList[0].wickets, 1);
    assert.equal(sb.inningsList[0].overs, '0.3');
  });

  it('never bowls into Innings 2 when another instance externally resets the match cycle', async () => {
    await instance.simulator.resetMatch('demo');

    // Finish Innings 1 (10 wickets) and bowl 1 ball in Innings 2 so in-memory state holds innings=2
    for (let w = 0; w < 10; w += 1) {
      await instance.simulator.deliverBall('demo', { wicket: true, wicketType: 'bowled' });
    }
    const inn2Ball = await instance.simulator.deliverBall('demo', { runs: 4 });
    assert.equal(inn2Ball.innings, 2);

    // Simulate ANOTHER server instance resetting the cycle directly in MongoDB (bypassing this.states)
    await instance.db.incrementMatchCycle('demo');

    // Next ball from THIS simulator MUST discard stale state and start Innings 1 (India, 0.1)
    const freshBall = await instance.simulator.deliverBall('demo', { runs: 1 });
    assert.equal(freshBall.innings, 1);
    assert.equal(freshBall.battingTeam, 'India');
    assert.equal(freshBall.ballLabel, '0.1');
  });

  it('shows Innings Break after Innings 1 and rotates to the next tournament fixture after both innings end', async () => {
    await instance.simulator.resetMatch('demo');
    const prevSeq = await instance.db.getMaxSeq('demo');
    const beforeMatch = (await instance.db.getMatch('demo'))!;

    // Complete Innings 1 via 10 wickets
    for (let w = 0; w < 10; w += 1) {
      await instance.simulator.deliverBall('demo', { wicket: true, wicketType: 'bowled' });
    }
    const inn1EndBalls = await instance.db.getBallsForCycle('demo', beforeMatch.currentCycle);
    const breakSb = computeScoreboard(beforeMatch, inn1EndBalls);
    assert.equal(breakSb.currentInnings, 2);
    assert.match(breakSb.statusText, /^Innings Break/);

    // Complete Innings 2 by reaching target (1 run)
    await instance.simulator.deliverBall('demo', { runs: 1 });
    const afterInn2Balls = await instance.db.getBallsForCycle('demo', beforeMatch.currentCycle);
    const endSb = computeScoreboard(beforeMatch, afterInn2Balls);
    assert.equal(endSb.status, 'completed');

    // Rotate to the next tournament match
    const { cycle, match: nextMatch } = await instance.simulator.resetMatch('demo', {
      rotateFixture: true,
    });
    assert.ok(nextMatch);
    assert.equal(nextMatch!.id, 'demo');
    assert.equal(cycle, beforeMatch.currentCycle + 1);
    assert.notEqual(nextMatch!.title, beforeMatch.title);
    assert.equal(nextMatch!.playingXI?.teamA.length, 11);
    assert.equal(nextMatch!.playingXI?.teamB.length, 11);

    // First ball of the new tournament fixture MUST keep strictly increasing seq
    const nextFirstBall = await instance.simulator.deliverBall('demo', { runs: 4 });
    assert.ok(nextFirstBall.seq > prevSeq);
    assert.equal(nextFirstBall.innings, 1);
    assert.equal(nextFirstBall.ballLabel, '0.1');
  });
});
