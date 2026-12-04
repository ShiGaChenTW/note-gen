// Fork（almanac ALMNC-109）：@a2ui/agent 的入口會 import Node 的 fs（只有 FileSystemCatalogProvider、Skill 讀目錄時用到）。
// App 只用它的提示產生、解析與驗證，從不呼叫那兩個功能；next.config.ts 在瀏覽器端把 'fs' 指到這個空模組，讓前端能打包。
export {}
