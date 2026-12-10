variable "project_id" {
  type = string
}
variable "instance_name" {
  type = string
}

resource "google_monitoring_alert_policy" "high_cpu" {
  project      = var.project_id
  display_name = "CRMos Telephony — High CPU (>70%)"
  combiner     = "OR"

  conditions {
    display_name = "VM CPU utilization > 70% for 5m"
    condition_threshold {
      filter          = "resource.type = \"gce_instance\" AND metric.type = \"compute.googleapis.com/instance/cpu/utilization\""
      duration        = "300s"
      comparison      = "COMPARISON_GT"
      threshold_value = 0.70
      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MEAN"
      }
    }
  }
}

resource "google_monitoring_alert_policy" "high_memory" {
  project      = var.project_id
  display_name = "CRMos Telephony — High RAM (>80%)"
  combiner     = "OR"

  conditions {
    display_name = "Ops Agent Memory utilization > 80% for 5m"
    condition_threshold {
      filter          = "resource.type = \"gce_instance\" AND metric.type = \"agent.googleapis.com/memory/percent_used\" AND metric.labels.state = \"used\""
      duration        = "300s"
      comparison      = "COMPARISON_GT"
      threshold_value = 80
      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MEAN"
      }
    }
  }
}

resource "google_monitoring_alert_policy" "high_disk" {
  project      = var.project_id
  display_name = "CRMos Telephony — High Disk Usage (>75%)"
  combiner     = "OR"

  conditions {
    display_name = "Ops Agent Disk utilization > 75% for 5m"
    condition_threshold {
      filter          = "resource.type = \"gce_instance\" AND metric.type = \"agent.googleapis.com/disk/percent_used\" AND metric.labels.state = \"used\""
      duration        = "300s"
      comparison      = "COMPARISON_GT"
      threshold_value = 75
      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MEAN"
      }
    }
  }
}
