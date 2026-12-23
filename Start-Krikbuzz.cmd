@echo off
cd /d "%~dp0"
if not exist node_modules (
 call npm.cmd ci || goto fail
 call npx.cmd prisma generate || goto fail
)
if not exist dist\index.html call npm.cmd run build || goto fail
if not exist build\server.js call npm.cmd run build || goto fail
echo Open http://127.0.0.1:3000 after the server is ready.
node run.mjs
:fail
pause
