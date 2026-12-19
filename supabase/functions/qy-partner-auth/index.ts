import {createClient} from "npm:@supabase/supabase-js@2.49.4";
import {makeHandler} from "./partner-handler.mjs";
const url=Deno.env.get("SUPABASE_URL")!;
const secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const anon=Deno.env.get("SUPABASE_ANON_KEY")!;
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
Deno.serve(makeHandler(()=>({admin:createClient(url,secret,options),client:createClient(url,anon,options)})));
