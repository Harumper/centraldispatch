/**
 * Logs Service
 * Handles fetching and streaming container logs
 * for Traefik instances via Dockerode.
 */

import Docker from 'dockerode';
import prisma from '../../config/database.js';
import { docker } from './dockerClient.js';

/** Options for fetching container logs */
interface LogOptions {
  tail?: number;
  since?: number;
}

/** A single parsed log line */
interface LogLine {
  type: 'stdout' | 'stderr';
  message: string;
}

/** A log line with timestamp for streaming */
interface StreamLogLine extends LogLine {
  timestamp: string;
}

/**
 * Get container logs for a Traefik instance
 * @param instanceId - The instance ID
 * @param options - { tail, since }
 * @returns Array of log lines with type and message
 */
export async function getContainerLogs(instanceId: string, options: LogOptions = {}): Promise<LogLine[]> {
  const instance = await prisma.traefikInstance.findUnique({
    where: { id: instanceId }
  });

  if (!instance) {
    throw new Error('Instance not found');
  }

  const { tail = 100, since = 0 } = options;

  try {
    const containers = await docker.listContainers({
      all: true,
      filters: { name: [instance.containerName] }
    });

    if (containers.length === 0) {
      throw new Error('Container not deployed');
    }

    const container: Docker.Container = docker.getContainer(containers[0].Id);
    const logs = await container.logs({
      stdout: true,
      stderr: true,
      tail,
      since,
      timestamps: true
    });

    // Parse the logs buffer - Docker adds 8-byte header per line
    const lines: LogLine[] = [];
    let offset: number = 0;
    const buffer: Buffer = Buffer.isBuffer(logs) ? logs : Buffer.from(logs as string);

    while (offset < buffer.length) {
      // First byte indicates stream type (1=stdout, 2=stderr)
      const streamType: number = buffer[offset];
      // Bytes 4-7 are the size (big-endian)
      const size: number = buffer.readUInt32BE(offset + 4);
      // Extract the actual log message
      const message: string = buffer.slice(offset + 8, offset + 8 + size).toString('utf8');

      if (message.trim()) {
        lines.push({
          type: streamType === 2 ? 'stderr' : 'stdout',
          message: message.trim()
        });
      }

      offset += 8 + size;
    }

    return lines;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to get logs: ${message}`);
  }
}

/**
 * Stream container logs for a Traefik instance in real-time
 * @param instanceId - The instance ID
 * @param onData - Callback for each log line
 * @param onError - Callback on error
 * @param onEnd - Callback when stream ends
 * @returns A function to stop the stream
 */
export async function streamContainerLogs(
  instanceId: string,
  onData: (line: StreamLogLine) => void,
  onError: (err: Error) => void,
  onEnd: () => void
): Promise<() => void> {
  const instance = await prisma.traefikInstance.findUnique({
    where: { id: instanceId }
  });

  if (!instance) {
    throw new Error('Instance not found');
  }

  try {
    const containers = await docker.listContainers({
      all: true,
      filters: { name: [instance.containerName] }
    });

    if (containers.length === 0) {
      throw new Error('Container not deployed');
    }

    const container: Docker.Container = docker.getContainer(containers[0].Id);

    const stream = await container.logs({
      stdout: true,
      stderr: true,
      follow: true,
      tail: 50,
      timestamps: true
    }) as unknown as NodeJS.ReadableStream;

    // Parse Docker stream format
    let buffer: Buffer = Buffer.alloc(0);

    stream.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);

      // Process complete frames
      while (buffer.length >= 8) {
        const size: number = buffer.readUInt32BE(4);
        if (buffer.length < 8 + size) break;

        const streamType: number = buffer[0];
        const message: string = buffer.slice(8, 8 + size).toString('utf8').trim();

        if (message) {
          onData({
            type: streamType === 2 ? 'stderr' : 'stdout',
            message,
            timestamp: new Date().toISOString()
          });
        }

        buffer = buffer.slice(8 + size);
      }
    });

    stream.on('error', (err: Error) => {
      onError(err);
    });

    stream.on('end', () => {
      onEnd();
    });

    // Return a function to stop the stream
    return () => {
      (stream as NodeJS.ReadableStream & { destroy: () => void }).destroy();
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to stream logs: ${message}`);
  }
}
