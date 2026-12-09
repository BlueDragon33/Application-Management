"use server";

import {getChatGPTUser} from "../../chatgpt-auth";
import {accountLibrary} from "./entertainment-d1";
import type {Change} from "./entertainment-model";

export async function updateEntertainment(change?:Change){
 const user=await getChatGPTUser();
 return user ? accountLibrary(user.email,change) : {error:"Cần đăng nhập App-Management."};
}
