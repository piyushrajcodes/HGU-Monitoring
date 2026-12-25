import pytest

from app.domain.errors import RequestValidationError, UnknownTagError


def test_statistics_use_clean_values_and_preserve_source_quality(portal):
    result = portal.statistics_service.statistics(portal.history, "GWA.48GDI018.PV")
    assert result["count"] == 11545
    assert result["current_missing_count"] == 0
    assert result["source_missing_count"] == 126
    assert result["minimum"] <= result["median"] <= result["maximum"]


def test_history_is_timestamped_and_paginated(portal):
    result = portal.statistics_service.history(
        portal.history, "GWA.48TI0509.PV", limit=2, offset=1
    )
    assert result["total"] == 11545
    assert len(result["items"]) == 2
    assert result["items"][0]["timestamp"] == "2026-10-01T06:10:00"
    assert isinstance(result["items"][0]["value"], float)


def test_invalid_tag_and_range_are_reported(portal):
    with pytest.raises(UnknownTagError):
        portal.statistics_service.statistics(portal.history, "NO.SUCH.TAG")
    with pytest.raises(RequestValidationError):
        portal.statistics_service.history(portal.history, "GWA.48TI0509.PV", limit=0)
    with pytest.raises(RequestValidationError):
        portal.statistics_service.history(
            portal.history,
            "GWA.48TI0509.PV",
            start="not-a-date",
        )


def test_quality_summary_distinguishes_current_and_source_missing(portal):
    result = portal.quality_service.summary(portal.history)
    assert result["current_missing_value_count"] == 0
    assert result["source_missing_value_count_from_audit"] == 176
    assert result["tags_with_source_missing_values"] == 6
    assert result["constant_sensor_candidates"] == 10
    assert result["duplicate_signal_mappings"] == 39
    assert result["timestamp_coverage"] == 1.0


def test_supplied_anomaly_artifact_counts_and_model_metadata(portal):
    summary = portal.anomaly_service.summary()
    assert summary["candidate_count"] == 1731
    assert summary["periods"]["train"]["records"] == 9236
    assert summary["periods"]["train"]["candidate_count"] == 142
    assert summary["periods"]["holdout"]["records"] == 2309
    assert summary["periods"]["holdout"]["candidate_count"] == 1589
    status = portal.model_service.status(portal.history, portal.anomaly_service)
    assert status["feature_count"] == 224
    assert status["pca_component_count"] == 69
    assert status["explained_variance_ratio_sum"] == pytest.approx(0.9506610839)


def test_candidate_tag_filter_and_pagination(portal):
    all_candidates = portal.anomaly_service.candidates(limit=1)
    assert all_candidates["total"] == 1731
    assert len(all_candidates["items"]) == 1
    tag_candidates = portal.anomaly_service.candidates(
        tag_id=all_candidates["items"][0]["top_contributing_tags"][0], limit=2
    )
    assert tag_candidates["items"]
    assert all(
        tag_candidates["items"][0]["candidate_status"]
        == "unreviewed_statistical_candidate"
        for _ in tag_candidates["items"]
    )


def test_tag_catalog_contains_live_stats_and_paginates(portal):
    result = portal.statistics_service.list_tags(
        portal.history, search="GWA.48TI0509", limit=1
    )
    assert result["total"] == 1
    assert result["items"][0]["tag_id"] == "GWA.48TI0509.PV"
    assert result["items"][0]["data_type"] == "float64"
    assert result["items"][0]["missing_value_percentage"] == 0
