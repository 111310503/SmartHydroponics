#pragma once
#define DHT_MODEL DHT22
constexpr int DHT_PIN = 4;
constexpr int LIGHT_PIN = 34;
constexpr char WIFI_NAME[] = "YOUR_WIFI";
constexpr char WIFI_PASSWORD[] = "YOUR_PASSWORD";
constexpr char ENDPOINT[] = "http://YOUR_SERVER_IP:8080/api/environment";
constexpr char DEVICE_TOKEN[] = "YOUR_DEVICE_TOKEN";
// For HTTPS, paste the server's trusted root CA certificate in PEM format.
constexpr char ROOT_CA[] = "";
