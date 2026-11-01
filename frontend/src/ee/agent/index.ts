// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Entry point of the backend cert agent module's screens — reached only through the core's eeModules.ts. */
export { default as AgentPage } from './AgentPage';
export { default as AgentIdentities } from './AgentIdentities'; // lot IA-3a: the agents' section of the TLS page's « Machine identities » tab
export { default as BackendAgentNote } from './BackendAgentNote'; // lot T4′: the backend page's read-only note (its agent tab is gone)
export { default as ServiceAgents } from './ServiceAgents';
export { default as AgentCanvasOverlay } from './AgentCanvasOverlay'; // lot UI-4c
export { default as AgentCoverageMark } from './AgentCoverageMark'; // lot T1: « an agent covers this domain »
export { default as DomainAgentCoverage } from './DomainAgentCoverage'; // lot T1: the Termination tab's read-only list
export { default as HostPassthrough } from './HostPassthrough'; // lot passthrough P4: per host, in the Termination block
