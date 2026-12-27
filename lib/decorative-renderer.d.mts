export type DecorativeState = 'ready' | 'lost' | 'failed';
export function decorativeRenderer<T>(host: HTMLElement, create: () => T, canvasOf: (renderer:T) => EventTarget | null | undefined, options?: { restoresContext?: boolean }): { renderer:T; available():boolean; unavailable():void; invalidate():void; onChange(listener:(state:DecorativeState)=>void):()=>void; draw(draw:()=>void):boolean; dispose():void } | null;
export function disposeDecorative(...disposers:(()=>void)[]):void;
export function ownedDecorativeLoads<T extends {dispose():void}>(options?: {timeoutMs?:number;timer?:Pick<typeof globalThis,'setTimeout'|'clearTimeout'>}):{ load(begin:(resolve:(resource:T)=>void,reject:(error:unknown)=>void)=>T):Promise<T>; dispose():void };

export type DecorativeSceneVisibility = {visible():boolean; onVisibility(listener:()=>void):()=>void};
export function watchDecorativeScene(host:HTMLElement, open:(scene:DecorativeSceneVisibility)=>(()=>void)|void):()=>void;
export function decorativeSize(host:HTMLElement,maxPixelRatio:number):{width:number;height:number;pixelRatio:number};

export function ambientPaintPaused(doc:Document,includeLoader?:boolean):boolean;
export function watchAmbientPause(doc:Document,listener:(paused:boolean)=>void,includeLoader?:boolean):(()=>void)|null;
