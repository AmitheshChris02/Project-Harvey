package events

import (
	"encoding/json"
	"trustedasset/model"
)

func EmitAssetRegistered(stub interface{ SetEvent(string, []byte) error }, result model.WriteResult) error {
	payload, err := json.Marshal(result)
	if err != nil {
		return err
	}
	return stub.SetEvent("AssetRegistered", payload)
}
