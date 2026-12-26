#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <time.h>
#include <DHT.h>
#include "settings.h"

DHT sensor(DHT_PIN, DHT_MODEL);

void setup() {
  Serial.begin(115200);
  sensor.begin();
  analogReadResolution(12);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  delay(3000);
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Waiting for Wi-Fi");
    WiFi.reconnect();
    delay(15000);
    return;
  }

  float temperature = sensor.readTemperature();
  float humidity = sensor.readHumidity();
  if (isnan(temperature) || isnan(humidity)) {
    Serial.println("DHT read failed");
    delay(5000);
    return;
  }

  int light = analogRead(LIGHT_PIN);
  char body[128];
  snprintf(body, sizeof(body),
           "{\"temperature\":%.2f,\"humidity\":%.2f,\"light_raw\":%d}",
           temperature, humidity, light);
  WiFiClient local;
  WiFiClientSecure secure;
  bool useTls = String(ENDPOINT).startsWith("https://");
  if (useTls) {
    if (!ROOT_CA[0] || time(nullptr) < 1700000000) {
      Serial.println("HTTPS needs a root CA and synchronized clock");
      delay(10000);
      return;
    }
    secure.setCACert(ROOT_CA);
  }
  WiFiClient& client = useTls ? static_cast<WiFiClient&>(secure) : local;
  HTTPClient http;
  if (http.begin(client, ENDPOINT)) {
    http.setTimeout(5000);
    http.addHeader("Content-Type", "application/json");
    http.addHeader("Authorization", String("Bearer ") + DEVICE_TOKEN);
    int status = http.POST(String(body));
    Serial.printf("HTTP %d  %s\n", status, body);
    http.end();
  }
  delay(60000);
}
