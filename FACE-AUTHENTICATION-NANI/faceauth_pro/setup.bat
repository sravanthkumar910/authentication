@echo off
echo.
echo  ╔══════════════════════════════════════════╗
echo  ║   FaceAuth Pro  -  Setup ^& Launch       ║
echo  ╚══════════════════════════════════════════╝
echo.

python --version >nul 2>&1 || (echo [ERROR] Python not found && pause && exit /b 1)
echo [OK] Python found

if not exist "venv" (
    echo Creating virtual environment...
    python -m venv venv
)
call venv\Scripts\activate
echo [OK] venv activated

echo Installing packages...
pip install --upgrade pip -q
pip install -r requirements.txt -q
echo [OK] Packages installed

echo.
echo  Starting server at http://localhost:5000
echo.
python app.py
pause
