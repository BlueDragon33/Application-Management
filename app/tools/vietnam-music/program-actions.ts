"use server";

import { getChatGPTUser } from "../../chatgpt-auth";
import { cloudProgramDb, saveCloudProgram } from "./program-d1";

export async function storeVietnamMusicProgram(json:string) {
  const user=await getChatGPTUser();
  return user ? await saveCloudProgram(await cloudProgramDb(),user.email,json) : false;
}
