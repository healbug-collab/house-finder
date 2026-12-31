@echo off
chcp 65001 >nul
cd /d "%~dp0"
where git >nul 2>&1 || (echo Git이 없습니다. Git for Windows를 먼저 설치하세요. & pause & exit /b 1)
if not exist .git (
  git init -b main
  git remote add origin https://github.com/healbug-collab/house-finder.git
)
git config user.name >nul 2>&1 || git config user.name "healbug-collab"
git config user.email >nul 2>&1 || git config user.email "healbug-collab@users.noreply.github.com"
git add -A
git commit -m "update"
git push -u origin main
if errorlevel 1 (echo 올리지 못했습니다. 위 오류를 확인하세요.) else (echo 올렸습니다. GitHub의 Actions에서 빌드를 확인하세요.)
pause
