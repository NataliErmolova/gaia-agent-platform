/* eslint-disable @typescript-eslint/no-explicit-any */
// No-op stand-in for the website's Assistant bridge (lib/ai). The copied UI library calls these hooks so the
// assistant can see and press controls; this demo has no assistant, so every hook registers nothing.
import { createContext, Fragment, createElement, useCallback, type ReactNode, type RefCallback } from 'react';

export type AffordanceEffect = string;
export type Affordance = any;
export type AffordanceHandler = (...args: any[]) => any;
export type TypedValue = any;
export type TabsVerb = string;
export type IntentResult = any;
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export type DefaultIntentOverrides<V = string> = any;
export type AiHint =
  | false
  | { id?: string; label?: string; type?: string; effect?: AffordanceEffect; description?: string; invoke?: string | false; sensitive?: boolean };
export type AiPrimitiveSpec = { primitive: string; onInvoke?: (name: string, args: Record<string, unknown>) => any; [key: string]: any };
export interface AiPrimitiveBinding<E extends HTMLElement = HTMLElement> {
  active: boolean;
  ref: RefCallback<E>;
  props: Record<string, unknown>;
  componentId: string | null;
  sensitive: boolean;
}
export interface AiRegionValue { path: string; label?: string; sensitive: boolean }

const noopRef = () => {};
export function useAiPrimitive<E extends HTMLElement = HTMLElement>(_spec: AiPrimitiveSpec, _ai?: AiHint): AiPrimitiveBinding<E> {
  return { active: false, ref: noopRef, props: {}, componentId: null, sensitive: false };
}
export function useAiComponent<E extends HTMLElement = HTMLElement>(_spec: any, _onInvoke?: (name: string, args: Record<string, unknown>) => any): AiPrimitiveBinding<E> & Record<string, any> {
  return { active: false, ref: noopRef, props: {}, componentId: null, sensitive: false };
}
export function useAiRegion(): AiRegionValue | null { return null; }
export function useAiApp(): any { return null; }
export function useAiAppId(): string | null { return null; }
export function AiRegion({ children }: { id?: string; label?: string; record?: any; children?: ReactNode }) { return createElement(Fragment, null, children); }
export function AiBlockingLayer({ children }: { children?: ReactNode } & Record<string, any>) { return createElement(Fragment, null, children); }
export const affordance = (spec: any): any => spec;
export const fillAffordance = (..._a: any[]): any => undefined;
export const textValue = (v?: any): any => v;
export const numberValue = (v?: any): any => v;
export const booleanValue = (v?: any): any => v;
export const arrayValue = (v?: any, ..._rest: any[]): any => v;
export const dateValue = (v?: any): any => v;
export const typeAiHint = (..._a: any[]): any => undefined;
export const intent = (spec: any): any => spec;
export const intentResultValue = (v?: any): any => v;
export const intentSegment = (v: any): string => String(v ?? '');
export const regionQualifier = (..._a: any[]): string => '';
export const tabsIntentSpecs = (..._a: any[]): any[] => [];
export const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
export const readStringArg = (args: any, key: string, ..._r: any[]): string | null => (typeof args?.[key] === 'string' ? args[key] : null);
export function readIntArg(args: any, key: string): number | null;
export function readIntArg(args: any, key: string, fallback: number): number;
export function readIntArg(args: any, key: string, fallback?: number): number | null { return Number.isInteger(args?.[key]) ? args[key] : (fallback ?? null); }
export const isSensitiveField = (_f: any) => false;
export const redactText = (t: string) => t;
export const AiCollectionContext = createContext<any>(null);
export function useNoopCallback() { return useCallback(() => {}, []); }
