// ===========================================
// Image Digest Service
// Handles checking local and remote Docker image digests
// ===========================================

import Docker from 'dockerode';
import axios, { type AxiosResponse } from 'axios';

const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });

// ===========================================
// Image Digest Checking
// ===========================================

interface UpdateCheckResult {
  updateAvailable: boolean;
  localDigest: string | null;
  remoteDigest: string | null;
  error: string | null;
}

interface DockerAuthResponse {
  token: string;
}

/**
 * Get the local digest of a container's image
 */
async function getLocalImageDigest(containerId: string): Promise<string | null> {
  try {
    const container = docker.getContainer(containerId);
    const info = await container.inspect();
    const imageId: string = info.Image;

    const image = docker.getImage(imageId);
    const imageInfo = await image.inspect();

    // RepoDigests contains the registry digest
    const repoDigests: string[] = imageInfo.RepoDigests || [];
    if (repoDigests.length > 0) {
      // Format: "traefik:latest@sha256:abc123..."
      const digest: string | undefined = repoDigests[0].split('@')[1];
      return digest ?? null;
    }

    // Fallback to image ID
    return imageInfo.Id;
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`[ContainerUpdate] Error getting local digest:`, errorMessage);
    return null;
  }
}

/**
 * Get the remote digest from Docker Hub or registry
 */
async function getRemoteImageDigest(imageName: string): Promise<string | null> {
  try {
    // Parse image name
    let registry: string = 'registry-1.docker.io';
    let repository: string = imageName;
    let tag: string = 'latest';

    // Handle tag
    if (repository.includes(':')) {
      const parts: string[] = repository.split(':');
      repository = parts[0];
      tag = parts[1];
    }

    // Handle registry prefix
    if (repository.includes('/') && repository.split('/')[0].includes('.')) {
      const parts: string[] = repository.split('/');
      registry = parts[0];
      repository = parts.slice(1).join('/');
    }

    // Add library/ prefix for official images
    if (!repository.includes('/')) {
      repository = `library/${repository}`;
    }

    // Get auth token for Docker Hub
    let token: string | null = null;
    if (registry === 'registry-1.docker.io') {
      const authResponse: AxiosResponse<DockerAuthResponse> = await axios.get(
        `https://auth.docker.io/token?service=registry.docker.io&scope=repository:${repository}:pull`
      );
      token = authResponse.data.token;
    }

    // Get manifest
    const manifestUrl: string = `https://${registry}/v2/${repository}/manifests/${tag}`;
    const headers: Record<string, string> = {
      'Accept': 'application/vnd.docker.distribution.manifest.v2+json, application/vnd.oci.image.manifest.v1+json'
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response: AxiosResponse = await axios.head(manifestUrl, { headers });

    // The digest is in the Docker-Content-Digest header
    return response.headers['docker-content-digest'] as string | undefined ?? null;
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`[ContainerUpdate] Error getting remote digest for ${imageName}:`, errorMessage);
    return null;
  }
}

/**
 * Check if an update is available for a container
 */
async function checkContainerUpdate(containerId: string, imageName: string): Promise<UpdateCheckResult> {
  const localDigest: string | null = await getLocalImageDigest(containerId);
  const remoteDigest: string | null = await getRemoteImageDigest(imageName);

  if (!localDigest || !remoteDigest) {
    return {
      updateAvailable: false,
      error: 'Could not determine image digests',
      localDigest,
      remoteDigest
    };
  }

  const updateAvailable: boolean = localDigest !== remoteDigest;

  return {
    updateAvailable,
    localDigest,
    remoteDigest,
    error: null
  };
}

export {
  getLocalImageDigest,
  getRemoteImageDigest,
  checkContainerUpdate
};
