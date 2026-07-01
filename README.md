# BigQuery Release Notes Viewer

A web application built using Python Flask, plain vanilla HTML, JavaScript, and CSS that fetches BigQuery Release Notes, presents them in an elegant grouped layout, and allows you to share updates on X (Twitter).

## Features
- **Automatic Retrieval**: Retrieves release notes directly from the official Google Cloud Atom feed: `https://docs.cloud.google.com/feeds/bigquery-release-notes.xml`.
- **Intelligent Parser**: Automatically splits combined release logs into individual granular items (Features, Changes, Deprecations) and tags them with clean, colorful badges.
- **Refresh Mechanism**: Includes a refresh button with micro-animated loaders that requests bypass of server caches to get live notes.
- **X/Twitter Composer**: Allows you to click a card to open a custom Tweet builder which formats the note, enforces character length constraints (handling 23-character t.co shortenings), copies to clipboard, or opens Twitter web intent to post directly.
- **Security Hardened BFF**:
  - Bound only to `127.0.0.1:5000` to prevent unintended external access.
  - Employs `defusedxml` to mitigate XXE/Entity Expansion parsing vulnerabilities.
  - Implements custom CSP, clickjacking prevention, and `nosniff` security headers.
  - Full client-side DOM walker implementation replacing any unsafe `innerHTML` usage with strict `document.createElement()` and sanitizing all URLs to prevent XSS.

---

## Getting Started

### 1. Prerequisites
- Python 3.8 or higher installed on your system.

### 2. Setup Virtual Environment
The virtual environment is already initialized and dependencies are installed. To set it up manually, run:
```bash
# Create virtual environment
python3 -m venv venv

# Activate virtual environment
source venv/bin/activate

# Install requirements
pip install flask requests defusedxml
```

### 3. Run the Server
The application is pre-bound to `127.0.0.1` and runs on port `5000`. Run the server using:
```bash
./venv/bin/python app.py
```
*(Or if you activated the virtual environment: `python app.py`)*

### 4. Open the Web Application
Open your web browser and navigate to:
[http://127.0.0.1:5000/](http://127.0.0.1:5000/)

---

## Security Verification & Testing
Detailed test logs and security verification steps are documented in [verification_plan.md](file:///usr/local/google/home/jiahuill/.gemini/antigravity-cli/brain/d4bbccfa-492a-407d-a4b7-6feec422ecce/verification_plan.md).
