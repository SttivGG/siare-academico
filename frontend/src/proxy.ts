import { NextResponse } from "next/server";
import { kidsBase } from "./lib/kids-origin";

export function proxy() {
  const game = kidsBase();
  const frameSource = game ? `${game.protocol}//*.${game.host}` : "'none'";
  const response = NextResponse.next();
  response.headers.set("Content-Security-Policy", `frame-src ${frameSource}; frame-ancestors 'none'`);
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export const config = { matcher: "/kids" };
