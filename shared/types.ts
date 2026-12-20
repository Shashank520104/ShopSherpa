import type { IncomingMessage, ServerResponse } from 'node:http';

export type ActorType = 'human' | 'agent';

export interface HumanActor {
  type: 'human';
  sessionId: string;
  userId: string;
  userName: string;
  email: string;
  organizationId: string;
  orgName: string;
  roles: string[];
  spendLimitPaise: number;
  expiresAt: string;
}

export interface AgentActor {
  type: 'agent';
  userId: string;
  userName: string;
  organizationId: string;
  roles: string[];
  agentProfileId: string;
  agentName: string;
  scopes: string[];
  categoryIds: string[];
  perOrderPaise: number;
  monthlyPaise: number;
}

export type Actor = HumanActor | AgentActor;

export interface ErrorField {
  name: string;
  problem: string;
}

export interface RequestContext {
  req: IncomingMessage;
  res: ServerResponse;
  requestId: string;
  pathname: string;
  params: Record<string, string>;
  query: Record<string, string>;
  cookies: Record<string, string>;
  headers: IncomingMessage['headers'];
  rawBody: string;
  body: Record<string, any>;
  send: (status: number, data: unknown, extraHeaders?: Record<string, string | string[]>) => void;
}

export type RouteHandler = (ctx: RequestContext) => Promise<void> | void;

export interface ServiceFetchResult<T = any> {
  status: number;
  ok: boolean;
  data: T;
}
