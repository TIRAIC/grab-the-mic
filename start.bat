@echo off
start "" http://localhost:8770/
py -m http.server 8770 --bind 127.0.0.1 --directory "%~dp0."
