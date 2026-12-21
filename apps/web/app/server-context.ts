import { createContext } from 'react-router';

/** Site-wide facts that pages need for links and for what they tell search engines. */
export interface SiteSettings {
  /** The address visitors use, such as https://shop.example. No trailing slash. */
  origin: string;
  /** Whether search engines may index the public pages. Off for every demonstration build. */
  indexing: boolean;
}

/**
 * The parts of the browser's request that the page server passes on when it asks the API for
 * something on the visitor's behalf.
 */
export interface BrowserRequest {
  /**
   * The cookies the browser sent, by name. When the API sets or removes a cookie while this
   * request is being answered, the change is made here as well, so that the next question
   * put to the API in the same request already carries it (a page is rendered straight after
   * its form is handled).
   */
  cookies: Map<string, string>;
  /** The `Origin` header: where the form that was sent came from. Absent on a plain visit. */
  origin: string | undefined;
  /** The `Sec-Fetch-Site` header, which says whether another site started the request. */
  fetchSite: string | undefined;
  /** Sends a `Set-Cookie` header from the API on to the browser. */
  setCookie(header: string): void;
}

/** What the web server tells page code about the request it is rendering. */
export interface ServerContext {
  /** Where the server reaches the API. Used by loaders; never sent to the browser. */
  apiOrigin: string;
  /** Reference of the request being rendered, passed on to the API. */
  requestId: string;
  /** Nonce of the response's Content Security Policy. Absent in development. */
  nonce: string | undefined;
  /**
   * The visitor's address as the web server worked it out. It is passed to the API so that
   * the API's rate limit counts each visitor separately, not the web server as one caller.
   */
  clientAddress: string | undefined;
  /** What the visitor's browser sent with this request, as far as the API needs to know. */
  browser: BrowserRequest;
  site: SiteSettings;
  /**
   * What has already been asked of the API while answering this one request. Several loaders
   * run for one page; this lets them share an answer instead of asking twice.
   */
  cache: Map<string, Promise<unknown>>;
  /** Writes a failure to the server log together with the request reference. */
  reportError: (error: unknown, message: string) => void;
}

/** Read it in a loader or action with `context.get(serverContext)`. */
export const serverContext = createContext<ServerContext>();
