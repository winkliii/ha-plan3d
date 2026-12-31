#!/bin/sh
# Downloads Apple's YOLOv3 object detector (Core ML, 8-bit, 62 MB) used by the iOS app.
# Source: https://developer.apple.com/machine-learning/models/ — YOLOv3 (darknet) is public domain.
set -e
cd "$(dirname "$0")/../ios/Plan3D"
curl -sSfL -o YOLOv3Int8LUT.mlmodel https://ml-assets.apple.com/coreml/models/Image/ObjectDetection/YOLOv3/YOLOv3Int8LUT.mlmodel
echo "OK: ios/Plan3D/YOLOv3Int8LUT.mlmodel"
