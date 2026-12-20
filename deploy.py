import os
import sys

# --- Server Configuration ---
HOSTNAME = os.environ.get("DEPLOY_SSH_HOST")
PORT = os.environ.get("DEPLOY_SSH_PORT", "22")
USERNAME = os.environ.get("DEPLOY_SSH_USERNAME")

# --- Project Configuration ---
LOCAL_DIRECTORY = os.environ.get("DEPLOY_LOCAL_DIRECTORY", "dist")
REMOTE_DIRECTORY = os.environ.get("DEPLOY_REMOTE_DIRECTORY")

def upload_directory(sftp_client, local_path, remote_path):
    """
    Recursively uploads a directory and its contents to the remote server.
    """
    print(f"Creating remote directory: {remote_path}")
    try:
        # Create the target directory on the server if it doesn't exist.
        sftp_client.mkdir(remote_path)
    except IOError:
        # Directory already exists, which is fine.
        print(f"Directory {remote_path} already exists.")

    for item in os.listdir(local_path):
        local_item_path = os.path.join(local_path, item)
        remote_item_path = f"{remote_path}/{item}"

        if os.path.isfile(local_item_path):
            print(f"Uploading file: {local_item_path} -> {remote_item_path}")
            sftp_client.put(local_item_path, remote_item_path)
        elif os.path.isdir(local_item_path):
            # If it's a directory, recurse into it.
            upload_directory(sftp_client, local_item_path, remote_item_path)

def main():
    """
    Main function to connect to the server and start the upload process.
    """
    required = {
        "DEPLOY_SSH_HOST": HOSTNAME,
        "DEPLOY_SSH_USERNAME": USERNAME,
        "DEPLOY_REMOTE_DIRECTORY": REMOTE_DIRECTORY,
        "DEPLOY_SSH_PASSWORD": os.environ.get("DEPLOY_SSH_PASSWORD"),
    }
    missing = [name for name, value in required.items() if not value]
    if missing:
        sys.exit(f"Error: required environment variable(s) missing: {', '.join(missing)}.")
    if not PORT.isdecimal() or not 1 <= int(PORT) <= 65535:
        sys.exit("Error: DEPLOY_SSH_PORT must be an integer between 1 and 65535.")
    if not os.path.exists(LOCAL_DIRECTORY):
        sys.exit(f"Error: Local directory '{LOCAL_DIRECTORY}' not found. Did you run 'npm run build' first?")

    password = required["DEPLOY_SSH_PASSWORD"]
    import paramiko

    transport = None
    sftp = None
    try:
        # Establish the SSH connection
        transport = paramiko.Transport((HOSTNAME, int(PORT)))
        print("Connecting to server...")
        transport.connect(username=USERNAME, password=password)
        print("Connection successful!")

        # Create an SFTP client from the transport
        sftp = paramiko.SFTPClient.from_transport(transport)
        print(f"Starting upload of '{LOCAL_DIRECTORY}' to '{REMOTE_DIRECTORY}'...")

        # Start the recursive upload
        upload_directory(sftp, LOCAL_DIRECTORY, REMOTE_DIRECTORY)

        print("\n✅ Deployment complete!")

    except Exception as e:
        print(f"❌ An error occurred: {e}")
    finally:
        # Ensure the connection is closed
        if sftp:
            sftp.close()
        if transport:
            transport.close()
        print("Connection closed.")

if __name__ == "__main__":
    main()
