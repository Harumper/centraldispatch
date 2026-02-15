declare module 'ovh' {
  interface OvhOptions {
    endpoint: string;
    appKey: string;
    appSecret: string;
    consumerKey: string;
  }

  class Ovh {
    constructor(options: OvhOptions);
    requestPromised(method: string, path: string, data?: unknown): Promise<unknown>;
  }

  export = Ovh;
}
