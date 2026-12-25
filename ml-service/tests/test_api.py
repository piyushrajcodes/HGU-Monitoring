from app import create_app


def test_ml_endpoints_expose_historical_data_and_clear_limitations(portal):
    client = create_app(portal).test_client()

    health = client.get("/ml/health")
    assert health.status_code == 200
    assert health.json["service_status"] == "ok"
    assert health.json["dataset_loading_status"] == "loaded"
    assert health.json["model_loading_status"] == "loaded_and_compatible"
    assert health.json["latest_available_timestamp"] == "2026-12-20T10:00:00"
    assert health.json["data_mode"] == "historical_replay"
    assert health.json["records"] == 11545

    overview = client.get("/ml/overview")
    assert overview.json["sensor_tag_count"] == 273
    assert overview.json["total_valid_readings"] == 3151785
    assert overview.json["current_missing_value_count"] == 0
    assert overview.json["constant_sensor_candidates"] == 10
    assert overview.json["data_coverage"] == 1.0
    assert overview.json["latest_timestamp"] == "2026-12-20T10:00:00"
    assert overview.json["anomaly_candidate_count"] == 1731
    assert overview.json["holdout_candidate_rate"] > 0.68

    tags = client.get("/ml/tags?search=GWA.48TI0509&limit=2")
    assert tags.status_code == 200
    assert tags.json["total"] == 1
    assert tags.json["items"][0]["tag_id"] == "GWA.48TI0509.PV"
    assert tags.json["items"][0]["data_type"] == "float64"
    assert "mean" in tags.json["items"][0]
    assert "constant_candidate" in tags.json["items"][0]

    tag = client.get("/ml/tags/GWA.48TI0509.PV/statistics")
    assert tag.status_code == 200
    assert tag.json["count"] == 11545

    history = client.get(
        "/ml/tags/GWA.48TI0509.PV/history?start=2026-10-01&end=2026-10-01&limit=2"
    )
    assert history.status_code == 200
    assert history.json["total"] == 108
    assert len(history.json["items"]) == 2

    anomalies = client.get(
        "/ml/anomalies?period=holdout&sort_by=hotelling_t2&sort_order=desc&limit=2"
    )
    assert anomalies.json["total"] == 1589
    assert len(anomalies.json["items"]) == 2
    assert (
        anomalies.json["items"][0]["hotelling_t2"]
        >= anomalies.json["items"][1]["hotelling_t2"]
    )
    assert "anomaly_score" not in anomalies.json["items"][0]
    assert "T² and SPE/Q" in anomalies.json["score_note"]
    assert anomalies.json["items"][0]["candidate_status"] == (
        "unreviewed_statistical_candidate"
    )

    quality = client.get("/ml/data-quality")
    assert quality.status_code == 200
    assert quality.json["duplicate_record_count"] == 0
    assert len(quality.json["constant_sensors"]) == 10
    assert len(quality.json["data_quality_audit"]) == 273

    model = client.get("/ml/model/status")
    assert model.json["feature_count"] == 224
    assert model.json["pca_component_count"] == 69

    prediction = client.post("/ml/predict")
    assert prediction.status_code == 501
    assert prediction.json["error"]["code"] == "prediction_not_configured"

    training = client.post("/ml/train")
    assert training.status_code == 403
    assert training.json["error"]["code"] == "training_forbidden"


def test_api_validation_errors_are_consistent(portal):
    client = create_app(portal).test_client()
    unknown_tag = client.get("/ml/tags/UNKNOWN/statistics")
    assert unknown_tag.status_code == 404
    assert unknown_tag.json["error"]["code"] == "tag_not_found"

    bad_limit = client.get("/ml/anomalies?limit=0")
    assert bad_limit.status_code == 400
    assert bad_limit.json["error"]["code"] == "invalid_request"

    bad_date = client.get("/ml/tags/GWA.48TI0509.PV/history?start=invalid")
    assert bad_date.status_code == 400
    assert bad_date.json["error"]["code"] == "invalid_request"

    reversed_range = client.get("/ml/anomalies?start=2026-12-01&end=2026-11-01")
    assert reversed_range.status_code == 400

    invalid_sort = client.get("/ml/anomalies?sort_by=anomaly_score")
    assert invalid_sort.status_code == 400

    invalid_score = client.get("/ml/anomalies?min_t2=NaN")
    assert invalid_score.status_code == 400

    unknown_contributor = client.get("/ml/anomalies?tag_id=UNKNOWN")
    assert unknown_contributor.status_code == 404


def test_empty_tag_and_anomaly_searches_are_successful(portal):
    client = create_app(portal).test_client()
    empty_tags = client.get("/ml/tags?search=not-a-real-tag")
    assert empty_tags.status_code == 200
    assert empty_tags.json == {"total": 0, "items": []}

    empty_candidates = client.get("/ml/anomalies?start=2027-01-01")
    assert empty_candidates.status_code == 200
    assert empty_candidates.json["total"] == 0
    assert empty_candidates.json["items"] == []


def test_unmatched_route_uses_central_json_error(portal):
    response = create_app(portal).test_client().get("/ml/not-a-route")
    assert response.status_code == 404
    assert response.json["error"]["code"] == "not_found"
