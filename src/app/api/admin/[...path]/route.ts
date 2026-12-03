import { endpoint } from "@/lib/api-handler";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = endpoint(true);
export const POST = GET;
export const PATCH = GET;
export const DELETE = GET;
