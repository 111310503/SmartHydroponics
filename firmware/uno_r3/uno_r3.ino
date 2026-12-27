#include <DHT.h>

const byte DHT_PIN = 2;
const byte LIGHT_PIN = A0;
DHT climate(DHT_PIN, DHT11);

void setup() {
  Serial.begin(9600);
  climate.begin();
  delay(2200);
}

void loop() {
  const float humidity = climate.readHumidity();
  const float temperature = climate.readTemperature();
  if (isnan(humidity) || isnan(temperature)) {
    Serial.println(F("DHT_ERROR"));
  } else {
    long sum = 0;
    for (byte i = 0; i < 16; ++i) {
      sum += analogRead(LIGHT_PIN);
      delay(2);
    }
    Serial.print(F("HYDRO1,"));
    Serial.print(temperature, 1);
    Serial.print(',');
    Serial.print(humidity, 1);
    Serial.print(',');
    Serial.println((sum + 8) / 16);
  }
  delay(30000UL);
}
