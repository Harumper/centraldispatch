import Docker from 'dockerode';

export const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });

export const CONFIG_BASE_PATH: string = process.env.TRAEFIK_CONFIG_PATH || '/app/traefik-instances';
export const HOST_CONFIG_PATH: string = process.env.HOST_CONFIG_PATH || '/var/lib/docker/volumes/traefik_manager_instances/_data';
export const HOST_CERTS_PATH: string = process.env.HOST_CERTS_PATH || '/docker_server/traefik_manager/certs';
