import {requireChatGPTUser} from "../../chatgpt-auth";
import RelaxAdmin from "./relax-admin";
export const dynamic="force-dynamic";
export default async function Page(){
 await requireChatGPTUser("/apps/relax");
 return <RelaxAdmin/>;
}
