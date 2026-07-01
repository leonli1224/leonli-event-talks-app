import time
import logging
import urllib.request
import urllib.error
from flask import Flask, render_template, jsonify, request
import defusedxml.ElementTree as ET

# Configure logging
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

app = Flask(__name__)

# Security configuration
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_EXPIRATION_SECONDS = 600  # 10 minutes cache

# Simple in-memory cache
cache = {
    "data": None,
    "last_fetched": 0
}

def fetch_and_parse_feed():
    """Fetches the XML feed from Google Cloud and parses it securely."""
    logging.info(f"Fetching release notes feed from: {FEED_URL}")
    try:
        req = urllib.request.Request(
            FEED_URL,
            headers={"User-Agent": "BigQueryReleaseNotesViewer/1.0 (Flask application)"}
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            xml_data = response.read()
    except urllib.error.URLError as e:
        logging.error(f"Failed to fetch XML feed: {e}")
        raise RuntimeError("Failed to retrieve the release notes feed from Google Cloud.")
    except Exception as e:
        logging.error(f"Unexpected error fetching feed: {e}")
        raise RuntimeError("An unexpected error occurred while fetching the release notes.")

    try:
        # Secure XML parsing using defusedxml to prevent XXE/Entity Expansion
        root = ET.fromstring(xml_data)
        
        # Namespace map for Atom feed
        ns = {"atom": "http://www.w3.org/2005/Atom"}
        
        entries = []
        for entry_node in root.findall("atom:entry", ns):
            # Extract elements safely
            title_node = entry_node.find("atom:title", ns)
            id_node = entry_node.find("atom:id", ns)
            updated_node = entry_node.find("atom:updated", ns)
            content_node = entry_node.find("atom:content", ns)
            
            # Find alternative link
            link_node = entry_node.find("atom:link[@rel='alternate']", ns)
            if link_node is None:
                link_node = entry_node.find("atom:link", ns)
            
            title = title_node.text if title_node is not None else "Unknown Date"
            entry_id = id_node.text if id_node is not None else ""
            updated = updated_node.text if updated_node is not None else ""
            content = content_node.text if content_node is not None else ""
            link = link_node.attrib.get("href", "") if link_node is not None else ""
            
            entries.append({
                "id": entry_id,
                "date": title,  # Typically Google uses the date for the entry title
                "updated": updated,
                "link": link,
                "content": content
            })
            
        return entries
    except Exception as e:
        logging.error(f"Error parsing XML content: {e}")
        raise RuntimeError("Failed to parse the release notes feed data.")

@app.route("/")
def index():
    """Serves the main application page."""
    # TODO(security): Ensure this application is only bound to localhost for testing.
    return render_template("index.html")

@app.route("/api/release-notes")
def get_release_notes():
    """BFF API endpoint that returns parsed release notes as JSON."""
    force_refresh = request.args.get("refresh", "false").lower() == "true"
    current_time = time.time()
    
    # Return cached data if valid and refresh not requested
    if not force_refresh and cache["data"] is not None and (current_time - cache["last_fetched"]) < CACHE_EXPIRATION_SECONDS:
        logging.info("Returning release notes from cache")
        return jsonify({
            "status": "success",
            "source": "cache",
            "data": cache["data"]
        })
        
    try:
        data = fetch_and_parse_feed()
        cache["data"] = data
        cache["last_fetched"] = current_time
        return jsonify({
            "status": "success",
            "source": "network",
            "data": data
        })
    except Exception as e:
        # Fall back to cache if available, otherwise return error
        if cache["data"] is not None:
            logging.warning(f"Error fetching notes: {e}. Falling back to cached data.")
            return jsonify({
                "status": "success",
                "source": "cache_fallback",
                "warning": str(e),
                "data": cache["data"]
            })
        
        # Display safe generic message to the client
        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

@app.after_request
def add_security_headers(response):
    """Appends security hardening headers to all HTTP responses."""
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    # Strict Content Security Policy
    # Allows self-served assets, Google Fonts, and connecting back to the server
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com; "
        "img-src 'self' data:; "
        "connect-src 'self'; "
        "frame-ancestors 'none';"
    )
    return response

if __name__ == "__main__":
    # Listen only on localhost/127.0.0.1 for development/testing as required
    logging.info("Starting Flask application on http://127.0.0.1:5000")
    app.run(host="127.0.0.1", port=5000, debug=True)
