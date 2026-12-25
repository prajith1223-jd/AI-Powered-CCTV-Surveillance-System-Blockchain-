'use strict';

const { Contract } = require('fabric-contract-api');

const ALLOWED_STATUSES = new Set([
  'PENDING',
  'UNDER_INVESTIGATION',
  'VERIFIED',
  'FALSE_ALARM',
]);

class IncidentContract extends Contract {
  /**
   * Record a newly flagged incident's metadata and SHA-256 video hash on the ledger.
   * Only hashes and metadata are stored on-chain; video files stay off-chain.
   */
  async recordIncident(ctx, id, cameraId, timestamp, category, aiScore, videoHash) {
    if (!id || !cameraId || !videoHash) {
      throw new Error('id, cameraId, and videoHash are required');
    }
    const existing = await ctx.stub.getState(id);
    if (existing && existing.length > 0) {
      throw new Error(`Incident ${id} already exists on the ledger`);
    }

    const txTimestamp = ctx.stub.getTxTimestamp();
    const recordedAt = new Date(txTimestamp.seconds.low * 1000).toISOString();

    const incident = {
      docType: 'incident',
      id,
      cameraId,
      timestamp,
      category,
      aiScore,
      videoHash,
      status: 'PENDING',
      authority: 'AI_System',
      recordedAt,
      updatedAt: recordedAt,
      txId: ctx.stub.getTxID(),
    };

    await ctx.stub.putState(id, Buffer.from(JSON.stringify(incident)));
    ctx.stub.setEvent('IncidentRecorded', Buffer.from(JSON.stringify({ id, cameraId, category, videoHash })));
    return JSON.stringify(incident);
  }

  /**
   * Update incident verification status (human-in-the-loop audit step).
   */
  async updateStatus(ctx, id, newStatus, authority) {
    if (!ALLOWED_STATUSES.has(newStatus)) {
      throw new Error(`Invalid status: ${newStatus}. Allowed: ${Array.from(ALLOWED_STATUSES).join(', ')}`);
    }
    const data = await ctx.stub.getState(id);
    if (!data || data.length === 0) {
      throw new Error(`Incident ${id} does not exist`);
    }

    const txTimestamp = ctx.stub.getTxTimestamp();
    const updatedAt = new Date(txTimestamp.seconds.low * 1000).toISOString();

    const incident = JSON.parse(data.toString());
    incident.status = newStatus;
    incident.authority = authority || 'UNKNOWN_OPERATOR';
    incident.updatedAt = updatedAt;
    incident.txId = ctx.stub.getTxID();

    await ctx.stub.putState(id, Buffer.from(JSON.stringify(incident)));
    ctx.stub.setEvent('IncidentStatusUpdated', Buffer.from(JSON.stringify({ id, newStatus, authority })));
    return JSON.stringify(incident);
  }

  /**
   * Read the current world state for a single incident.
   */
  async queryIncident(ctx, id) {
    const data = await ctx.stub.getState(id);
    if (!data || data.length === 0) {
      throw new Error(`Incident ${id} does not exist`);
    }
    return data.toString();
  }

  /**
   * Verify whether a supplied SHA-256 hash matches the immutable hash recorded on-chain.
   */
  async verifyVideoHash(ctx, id, candidateHash) {
    const data = await ctx.stub.getState(id);
    if (!data || data.length === 0) {
      throw new Error(`Incident ${id} does not exist`);
    }
    const incident = JSON.parse(data.toString());
    const match = incident.videoHash.toLowerCase() === String(candidateHash).toLowerCase();
    return JSON.stringify({
      id,
      match,
      onChainHash: incident.videoHash,
      candidateHash,
      status: incident.status,
      authority: incident.authority,
    });
  }

  /**
   * Return all incidents stored in world state (intended for small/demo ledgers).
   */
  async queryAllIncidents(ctx) {
    const results = [];
    const iterator = await ctx.stub.getStateByRange('', '');
    try {
      while (true) {
        const res = await iterator.next();
        if (res.value && res.value.value.toString()) {
          try {
            results.push(JSON.parse(res.value.value.toString('utf8')));
          } catch (_err) {
            results.push({ key: res.value.key, value: res.value.value.toString('utf8') });
          }
        }
        if (res.done) {
          break;
        }
      }
    } finally {
      await iterator.close();
    }
    return JSON.stringify(results);
  }

  /**
   * Return full immutable chain-of-custody history for an incident.
   */
  async getIncidentHistory(ctx, id) {
    const history = [];
    const iterator = await ctx.stub.getHistoryForKey(id);
    try {
      while (true) {
        const res = await iterator.next();
        if (res.value) {
          const record = {
            txId: res.value.txId,
            isDelete: res.value.isDelete,
            timestamp: new Date(res.value.timestamp.seconds.low * 1000).toISOString(),
            value: null,
          };
          if (res.value.value && res.value.value.length > 0) {
            record.value = JSON.parse(res.value.value.toString('utf8'));
          }
          history.push(record);
        }
        if (res.done) {
          break;
        }
      }
    } finally {
      await iterator.close();
    }
    return JSON.stringify(history);
  }
}

module.exports = IncidentContract;
