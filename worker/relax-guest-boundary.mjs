const locations=new Set(["/relax/app","/relax?status=pending","/relax?status=review","/relax?status=blocked","/relax?status=expired","/relax?status=limit"]);
const cookie=/^__Host-rx_session=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=\d{1,7}$/;
/** @param {Response|null} response @param {string[]} clear */
export function relaxGuestReturn(response,clear){
 const requested=response?.headers.get("location")??"";
 const raw=response?.headers.get("set-cookie");
 const accepted=response?.status===303&&locations.has(requested)&&(requested!=="/relax/app"||Boolean(raw&&cookie.test(raw)));
 const headers=new Headers({location:accepted?requested:"/relax?status=unavailable","cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"});
 for(const value of clear)headers.append("set-cookie",value);
 if(accepted&&requested==="/relax/app"&&raw&&cookie.test(raw))headers.append("set-cookie",raw);
 return new Response(null,{status:303,headers});
}
/** @param {unknown} value */
export function relaxGuestNotice(value){
 switch(value){
 case "pending":return "Nếu vừa đăng ký, hồ sơ đang chờ quản trị viên Relax duyệt. Khi được cấp quyền, hãy quay lại với cùng tài khoản Google.";
 case "blocked":return "Tài khoản chưa thể sử dụng Relax. Hãy liên hệ quản trị viên.";
 case "expired":return "Quyền truy cập đã hết hạn. Hãy liên hệ quản trị viên.";
 case "limit":return "Đã đủ 3 phiên trình duyệt. Hãy đăng xuất một phiên cũ rồi thử lại.";
 case "review":return "Không thể tự liên kết với hồ sơ cũ. Hãy liên hệ quản trị viên.";
 case "unavailable":return "Không thể hoàn tất đăng nhập Google. Hãy thử lại.";
 default:return "";
 }
}
